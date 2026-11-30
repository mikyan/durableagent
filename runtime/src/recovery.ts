import type {Registry,HookApi,Wake} from '@earendil-works/pi-durable';
import type {Context} from '@earendil-works/chord/context';
import {ExecutionBinding} from './project-bindings.js';

export type RecoveryConditions={network:'available'|'offline'|'unknown';userUnlocked:boolean};
export type RecoveryStatus={phase:'waiting';reason:'network-offline'|'network-unknown'|'first-unlock'|'model-retry'|'deferred-poll'|'external-unconfirmed';message:string;nextAt?:number;used?:number;limit?:number};
export type RecoveryProjection={conversations:{id:string;phase:string;recovery?:RecoveryStatus}[];completions:{identity:string;conversationId:string}[]};
export type RecoveryHost={conditions():Promise<RecoveryConditions>;subscribe(listener:()=>void):()=>void;publishWake(wake:Wake):Promise<void>;publishProjection?:(value:RecoveryProjection)=>Promise<void>;probe?:(workId:string)=>Promise<{allowed:boolean;used:number;at?:number;exhausted?:boolean}>;now?:()=>number};
export class RecoveryError extends Error {constructor(readonly code:string,message:string){super(message);}}
export async function recoveryPreflight(host:RecoveryHost){const facts=await host.conditions();if(!facts.userUnlocked)throw new RecoveryError('HOST_LOCKED','开机后请先解锁一次手机');}

/** Eligibility only. The SDK owns task identity, scheduling, retries and cancellation. */
export class Recovery {
 private version=0;
 private closed=false;
 private readonly listeners=new Set<()=>void>();
 private readonly waiting=new Map<string,RecoveryStatus>();
 private readonly unsubscribe:()=>void;
 private wakeTail:Promise<void>=Promise.resolve();
 private wakeFailure:unknown;
 private latestWake?:Wake;
 private modelDeadline?:number;
 setModelDeadline(at?:number){if(this.modelDeadline===at)return;this.modelDeadline=at;if(this.latestWake)this.schedule(this.latestWake);}
 constructor(private readonly host:RecoveryHost,private readonly publish:()=>void){this.unsubscribe=host.subscribe(()=>{this.changedConditions();this.publish();});}
 changedConditions(){this.version++;for(const wake of [...this.listeners])wake();}
 status(productId:string){const state=this.waiting.get(productId);return state?{...state}:undefined;}
 schedule(wake:Wake){if(this.closed)return;const fixed={...wake};this.latestWake=fixed;const at=this.modelDeadline;const combined=at===undefined?fixed:{...fixed,active:true,at:Math.min(fixed.at??Infinity,at)};this.wakeTail=this.wakeTail.then(()=>this.host.publishWake(combined)).then(()=>{this.wakeFailure=undefined;}).catch(error=>{this.wakeFailure=error;this.publish();});}
 async flushWake(){await this.wakeTail;if(this.wakeFailure&&this.latestWake&&!this.closed){this.schedule(this.latestWake);await this.wakeTail;}if(this.wakeFailure)throw this.wakeFailure;}
 install(registry:Registry,continuation?:(productId:string,context:Context)=>Promise<void>){registry.install({name:'application-recovery',hooks:[{task:'pi.generation',handlers:{beforeRequest:async(_request:unknown,api:HookApi,context:Context)=>{
  const binding=await api.snapshot(ExecutionBinding,api.conversationId,context);
  if(binding?.controlProductId)await continuation?.(binding.controlProductId,context);
  await this.model(binding?.controlProductId??undefined,context.abortSignal);
 }}}]});}
 async model(productId?:string,signal?:AbortSignal):Promise<void>{
  try{for(;;){
   if(this.closed||signal?.aborted)throw Error('恢复等待已结束');
   const version=this.version,conditions=await this.host.conditions();
   const status:RecoveryStatus|undefined=!conditions.userUnlocked?{phase:'waiting',reason:'first-unlock',message:'等待设备首次解锁'}:conditions.network==='available'?undefined:{phase:'waiting',reason:conditions.network==='offline'?'network-offline':'network-unknown',message:conditions.network==='offline'?'网络不可用，等待恢复后继续':'网络状态未知，等待网络恢复'};
   if(!status)return;
   if(productId){const prior=this.waiting.get(productId);this.waiting.set(productId,status);if(prior?.reason!==status.reason)this.publish();}
   await this.changed(version,signal);
  }}finally{if(productId&&this.waiting.delete(productId))this.publish();}
 }
 /** The caller remains in its SDK task. These bounded probes inspect the same effect;
  * they never prepare/start an execution or create a replacement submission. */
 async external(workId:string,productId:string,verified:()=>Promise<boolean>,probe:()=>Promise<void>,signal?:AbortSignal){
  try{for(;;){
   if(this.closed||signal?.aborted)throw Error('恢复等待已结束');
   const version=this.version;if(await verified())return;
   let budget:{allowed:boolean;used:number;at?:number;exhausted?:boolean};
   try{budget=await this.host.probe?.(workId)??{allowed:false,used:0,exhausted:true};}
   catch(error){
    if(typeof error!=='object'||error===null||!('code'in error)||error.code!=='HOST_RECOVERY_UNAVAILABLE')throw error;
    const status:RecoveryStatus={phase:'waiting',reason:'external-unconfirmed',message:'暂时读不到恢复记录，稍后会自动重试'};
    const old=this.waiting.get(productId);this.waiting.set(productId,status);if(JSON.stringify(old)!==JSON.stringify(status))this.publish();
    // Native metadata unavailability is not permission to return an unsafe tool
    // result. No external query or model attempt is spent by this local wait.
    await this.changed(version,signal,(this.host.now?.()??Date.now())+1000);continue;
   }
   const status:RecoveryStatus={phase:'waiting',reason:'external-unconfirmed',message:budget.exhausted?'多次尝试后仍无法确认命令结果，已暂停。请打开 Termux 后在“命令”里刷新状态':'命令结果还没确认，Termux 恢复后会继续',used:budget.used,limit:5,...(!budget.exhausted&&budget.at!==undefined?{nextAt:budget.at}:{})};
   const old=this.waiting.get(productId);this.waiting.set(productId,status);if(JSON.stringify(old)!==JSON.stringify(status))this.publish();
   if(budget.allowed){try{await probe();}catch(error){if(signal?.aborted)throw error;}if(await verified())return;}
   await this.changed(version,signal,budget.exhausted?undefined:budget.at);
  }}finally{if(this.waiting.delete(productId))this.publish();}
 }
 private changed(version:number,signal?:AbortSignal,at?:number):Promise<void>{return new Promise((resolve,reject)=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  const clean=()=>{this.listeners.delete(wake);signal?.removeEventListener('abort',abort);if(timer!==undefined)clearTimeout(timer);};
  const wake=()=>{clean();this.closed?reject(Error('恢复等待已结束')):resolve();};
  const abort=()=>{clean();reject(Error('运行已停止'));};
  this.listeners.add(wake);signal?.addEventListener('abort',abort,{once:true});
  if(at!==undefined)timer=setTimeout(wake,Math.max(1,Math.min(2147483647,at-(this.host.now?.()??Date.now()))));
  if(signal?.aborted)abort();else if(this.closed||this.version!==version)wake();
 });}
 close(){this.closed=true;this.unsubscribe();for(const wake of [...this.listeners])wake();this.waiting.clear();}
}
