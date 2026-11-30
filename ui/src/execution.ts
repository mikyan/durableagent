import {ApplicationClient,ApplicationFailure} from './client';

export type ExecutionState='queued'|'accepted_not_started'|'starting'|'running'|'stop_requested'|'stopped'|'not_started'|'completed'|'unknown';
export type TermuxDownloadSource='github'|'fdroid';
export type ExecutionRow={executionId:string;state:ExecutionState;sequence?:number;source?:'application';reason?:string;exitCode?:number|null;captureIncomplete?:boolean;scopeConfirmed?:boolean};
export type ExecutionView={rows:ExecutionRow[];conversationId?:string;nextCursor?:string;limited?:boolean;loading:boolean;connecting:boolean;copying:boolean;openingSource?:TermuxDownloadSource;pending:string[];connected:boolean;notice?:string;error?:string};
const states=new Set(['queued','accepted_not_started','starting','running','stop_requested','stopped','not_started','completed','unknown']);
function receipt(value:unknown):ExecutionRow {
  const row=value as ExecutionRow;
  if(!row||typeof row!=='object'||!/^[-A-Za-z0-9_]{1,128}$/.test(row.executionId)||!states.has(row.state)||row.sequence!==undefined&&(!Number.isSafeInteger(row.sequence)||row.sequence<0))throw Error('Termux 返回的数据无法识别。');
  return {...row};
}
/** Plain-language guidance for codes the Termux bridge can return. */
const TERMUX_MESSAGES:Record<string,string>={
  TERMUX_MISSING:'还没有安装 Termux。请先从 GitHub 或 F-Droid 安装，打开一次，再按下面的步骤设置。',
  TERMUX_PERMISSION_REQUIRED:'还没有允许本应用使用 Termux。请点“连接 Termux”，在系统弹窗里选择“允许”。',
  TERMUX_FORCE_STOPPED:'Termux 被系统或你手动“强行停止”了。请打开 Termux 一次，再回到这里，不需要重新设置。',
  SETUP_REQUIRED:'Termux 里还没有完成设置。请点“复制设置命令”，到 Termux 里粘贴运行，再回来连接。',
  TERMUX_SOURCE_UNVERIFIED:'还没确认这个 Termux 是官方版本。请连上网络后点“连接 Termux”，会自动检查一次。',
  TERMUX_SOURCE_UNAVAILABLE:'暂时连不上 GitHub，无法确认 Termux 是否官方版本。请检查网络后重试，不需要重装 Termux。',
  TERMUX_SOURCE_UNSUPPORTED:'这个 Termux 不是 GitHub 或 F-Droid 的官方版本（例如 Google Play 版），暂不支持。请不要直接卸载，先备份 Termux 里的数据。',
  TERMUX_CAPABILITY_UNSUPPORTED:'这个版本的 Termux 不支持被其他应用调用，请换成 GitHub 或 F-Droid 上的新版本。',
  TERMUX_START_UNCONFIRMED:'没能启动 Termux。请打开一次 Termux 让它留在后台，然后重试。',
  EXISTING_EXECUTOR_UNAVAILABLE:'Termux 没有响应。请打开一次 Termux，再回来重试；如果经常出现，请在系统设置里把 Termux 和本应用的电池设为“不限制”。',
  CONNECTION_ABSENT:'Termux 没有响应。请打开一次 Termux，再回来重试。',
  CONNECTION_UNCONFIRMED:'和 Termux 的连接中断了。请打开一次 Termux，再回来重试。',
  BOOTSTRAP_TIMEOUT_UNKNOWN:'等待 Termux 回应超时。请确认已在 Termux 里运行过设置命令，打开 Termux 后再连接一次。',
  BOOTSTRAP_UNCONFIRMED:'Termux 没有完成连接。请确认已在 Termux 里运行过设置命令，然后重试。',
  BOOTSTRAP_PROTOCOL_MISMATCH:'Termux 里的组件和应用版本不匹配。请把本应用更新到最新版本后重试。已有记录都还在，不需要重新设置 Termux。',
  INSTANCE_MISMATCH:'连上的不是之前配对的那个 Termux。请确认 Termux 没有被重装或清空过。已有记录都还在，不需要重新设置 Termux。',
  PAIRING_CONFLICT:'Termux 里的配对信息和应用记录不一致，可能是 Termux 被重装或清空过。为避免误操作，已暂停连接。',
  CHANNEL_BUSY:'Termux 正忙，请稍后再试。',
  CHANNEL_CLOSED:'连接已关闭，请重试。',
  TERMUX_DOWNLOAD_UNAVAILABLE:'没能打开浏览器。可以手动访问 https://github.com/termux/termux-app/releases 或 https://f-droid.org/packages/com.termux/。',
};
export class ExecutionCoordinator {
  private state:ExecutionView={rows:[],loading:false,connecting:false,copying:false,pending:[],connected:false};
  private generation=0;
  private reads=0;
  constructor(private readonly client:()=>ApplicationClient|undefined,private readonly changed:()=>void){}
  view=()=>this.state;
  private publish(patch:Partial<ExecutionView>){this.state={...this.state,...patch};this.changed();}
  reset(){++this.generation;++this.reads;this.publish({rows:[],conversationId:undefined,nextCursor:undefined,limited:false,loading:false,connecting:false,copying:false,openingSource:undefined,pending:[],connected:false,error:undefined,notice:undefined});}
  select(conversationId?:string){++this.reads;this.publish({rows:[],conversationId,nextCursor:undefined,limited:false,loading:false,pending:[],error:undefined});}
  private message(error:unknown){
    const code=error instanceof ApplicationFailure?error.code:undefined;
    const text=code?TERMUX_MESSAGES[code]:undefined;
    if(text)return text;
    return error instanceof Error&&error.message?error.message:'操作没有完成，请重试。';
  }
  async copySetup(){
    const client=this.client(),generation=this.generation;if(!client||this.state.copying)return;
    this.publish({copying:true,error:undefined});
    try{const value=await client.request<{copied:boolean}>('execution.copySetup',{});if(value?.copied!==true)throw Error('复制失败，请重试。');if(generation===this.generation)this.publish({notice:'已复制。打开 Termux，长按粘贴并回车运行，完成后回到这里点“连接 Termux”。'});}
    catch(error){if(generation===this.generation)this.publish({error:this.message(error)});}
    finally{if(generation===this.generation)this.publish({copying:false});}
  }
  async openDownload(source:TermuxDownloadSource){
    const client=this.client(),generation=this.generation;if(!client||this.state.openingSource)return;
    this.publish({openingSource:source,error:undefined,notice:undefined});
    try{const value=await client.request<{opened:boolean}>('execution.openDownload',{source});if(value?.opened!==true)throw new ApplicationFailure('TERMUX_DOWNLOAD_UNAVAILABLE','');if(generation===this.generation)this.publish({notice:'已在浏览器中打开下载页。'});}
    catch(error){if(generation===this.generation)this.publish({error:this.message(error)});}
    finally{if(generation===this.generation)this.publish({openingSource:undefined});}
  }
  async connect(){
    const client=this.client(),generation=this.generation;if(!client||this.state.connecting)return;
    this.publish({connecting:true,error:undefined,notice:undefined});
    try{const value=await client.request<{protocol:number;executorId:string;ledgerEpoch:string}>('execution.connect',{},60000);if(value?.protocol!==1||!value.executorId||!value.ledgerEpoch)throw Error('Termux 返回的数据无法识别。');if(generation===this.generation)this.publish({connected:true,notice:'Termux 已连接。之后需要运行命令时会自动启动它。'});}
    catch(error){if(generation===this.generation)this.publish({connected:false,error:this.message(error)});}
    finally{if(generation===this.generation)this.publish({connecting:false});}
  }
  async loadMore(){if(this.state.conversationId&&this.state.nextCursor&&!this.state.loading&&!this.state.limited)await this.refresh(this.state.conversationId,this.state.nextCursor);}
  async refresh(conversationId:string,cursor?:string,preserve=false){
    const client=this.client(),generation=this.generation;++this.reads;if(!client)return;
    if(this.state.conversationId!==conversationId)this.select(conversationId);
    const currentRead=this.reads;
    this.publish({loading:true,error:undefined});
    try{
      const value=await client.request<{executions:unknown[];nextCursor?:string|null}>('execution.list',{id:conversationId,...(cursor?{cursor}:{})});
      if(!Array.isArray(value?.executions)||value.executions.length>20||value.nextCursor!=null&&(typeof value.nextCursor!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(value.nextCursor)||value.nextCursor===cursor))throw Error('命令记录读取失败，请重试。');
      const incoming=value.executions.map(receipt);
      const rows=[...new Map([...(cursor||preserve?this.state.rows:[]),...incoming.map(row=>this.newer(row))].map(row=>[row.executionId,row])).values()];
      if(generation===this.generation&&currentRead===this.reads)this.publish({rows:rows.slice(0,1000),conversationId,nextCursor:preserve?this.state.nextCursor:value.nextCursor??undefined,limited:rows.length>=1000&&!!(preserve?this.state.nextCursor:value.nextCursor)});
    }catch(error){if(generation===this.generation&&currentRead===this.reads)this.publish({error:this.message(error)});}
    finally{if(generation===this.generation&&currentRead===this.reads)this.publish({loading:false});}
  }
  private newer(row:ExecutionRow){
    const previous=this.state.rows.find(item=>item.executionId===row.executionId);if(!previous)return row;
    // A later loss of contact is new information even without a new server event.
    // It cannot undo a confirmed terminal fact, but must qualify a past running receipt.
    if(row.source==='application')return previous.source!=='application'&&['completed','stopped','not_started'].includes(previous.state)?previous:row;
    return (previous.sequence??0)>(row.sequence??0)?previous:row;
  }
  query(executionId:string){return this.operate('execution.query',executionId);}
  cancel(executionId:string){return this.operate('execution.cancel',executionId);}
  private async operate(method:'execution.query'|'execution.cancel',executionId:string){
    const client=this.client(),generation=this.generation,conversationId=this.state.conversationId;
    if(!client||!this.state.rows.some(row=>row.executionId===executionId)||this.state.pending.includes(executionId))return;
    this.publish({pending:[...this.state.pending,executionId],error:undefined,notice:undefined});
    try{
      const row=receipt(await client.request(method,{executionId},12000));
      if(row.executionId!==executionId)throw Error('返回的结果不属于这条命令。');
      if(generation===this.generation&&conversationId===this.state.conversationId)this.publish({rows:this.state.rows.map(item=>item.executionId===executionId?this.newer(row):item),notice:row.state==='stop_requested'?'正在取消…':row.state==='unknown'?'暂时无法确认这条命令的结果。它不会被自动重新运行。':method==='execution.cancel'?'已取消。':'状态已更新。'});
      if(generation===this.generation&&conversationId===this.state.conversationId&&conversationId)void this.refresh(conversationId,undefined,true);
    }catch(error){if(generation===this.generation&&conversationId===this.state.conversationId)this.publish({error:this.message(error),notice:'没能获取最新状态，稍后可以再刷新。命令不会被重复运行。'});}
    finally{if(generation===this.generation&&conversationId===this.state.conversationId)this.publish({pending:this.state.pending.filter(id=>id!==executionId)});}
  }
}
