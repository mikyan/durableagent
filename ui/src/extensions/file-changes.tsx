import {useEffect,useRef,useState} from 'react';
import type {ConversationController,UiState} from '../controller';

type Change={operationId:string;executionId:string|null;bindingId:string;path:string;destination?:string;namespace:string;resourceId?:string;requestDigest?:string;sequence?:number;original:boolean;state:string;scopeConfirmed:boolean;diff:{available:boolean;text?:string;reason?:string}};
type UnknownChange={executionId:string;state:string;diff:{available:false;reason:'unknown_command_scope'}};
type Page={changes:Change[];nextCursor:string|null;documents?:{changes:Change[];limited:boolean};untrackedExecutions:UnknownChange[];untrackedLimited:boolean};
const id=(value:unknown)=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value);
const reasons:Record<string,string>={binary:'二进制文件，无法显示差异',too_large:'文件太大，无法显示差异',diff_too_large:'改动太多，无法显示差异',before_image_unavailable_after_interruption:'中途被打断，没有保留修改前的内容',unconfirmed:'还不确定文件有没有被改'};
function page(value:any):Page{
 if(!value||!Array.isArray(value.changes)||value.changes.length>20||value.nextCursor!==null&&!id(value.nextCursor)||!Array.isArray(value.untrackedExecutions)||value.untrackedExecutions.length>20||typeof value.untrackedLimited!=='boolean')throw Error('文件记录读取失败，请刷新重试。');
 if(value.documents!==undefined&&(!Array.isArray(value.documents.changes)||value.documents.changes.length>20||typeof value.documents.limited!=='boolean'))throw Error('文件记录读取失败，请刷新重试。');
 for(const row of [...value.changes,...value.documents?.changes??[]]){if(!row||!id(row.operationId)||row.executionId!==null&&!id(row.executionId)||typeof row.bindingId!=='string'||typeof row.path!=='string'||row.path.length>4096||row.destination!==undefined&&(typeof row.destination!=='string'||row.destination.length>4096)||typeof row.namespace!=='string'||typeof row.original!=='boolean'||typeof row.scopeConfirmed!=='boolean'||!['pending','prepared','applying','queued','accepted_not_started','running','stop_requested','completed','stopped','not_started','unknown'].includes(row.state)||!row.diff||typeof row.diff.available!=='boolean'||row.diff.available&&(typeof row.diff.text!=='string'||new TextEncoder().encode(row.diff.text).length>16384))throw Error('文件记录读取失败，请刷新重试。');}
 for(const row of value.untrackedExecutions)if(!id(row?.executionId)||row.diff?.available!==false||row.diff.reason!=='unknown_command_scope')throw Error('文件记录读取失败，请刷新重试。');
 return value;
}
function stateLabel(row:Change){if(row.state==='queued')return '排队中（等待其他写入完成）';if(row.state==='completed')return row.scopeConfirmed?'已修改':'已修改（命令可能仍在收尾）';if(row.state==='not_started'&&row.scopeConfirmed)return '未修改';return '结果待确认';}
const digest=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const terminal=(value:Change)=>value.scopeConfirmed&&['completed','stopped','not_started'].includes(value.state);
function documentReceipt(value:any,row:Change):Change {
 if(!value||value.protocol!==1||value.operationId!==row.operationId||value.resourceId!==row.resourceId||value.namespace!==row.namespace||value.requestDigest!==row.requestDigest||value.uri!==row.path||value.original!==true||!Number.isSafeInteger(value.sequence)||value.sequence<Number(row.sequence)||typeof value.scopeConfirmed!=='boolean'||!['accepted_not_started','running','stop_requested','completed','stopped','not_started','unknown'].includes(value.state))throw Error('文件记录读取失败，请刷新重试。');
 const next={...row,state:value.state,scopeConfirmed:value.scopeConfirmed,sequence:value.sequence,diff:value.diff??row.diff};
 if(terminal(row)&&(!terminal(next)||next.state!==row.state))throw Error('文件记录读取失败，请刷新重试。');
 if(!next.diff||typeof next.diff.available!=='boolean'||next.diff.available&&(typeof next.diff.text!=='string'||new TextEncoder().encode(next.diff.text).length>16384))throw Error('文件记录读取失败，请刷新重试。');
 return next;
}
function verificationLabel(value:any,confirmed:boolean):string {
 if(value?.status==='waiting'){verificationObservation(value.observation);return '省流模式下暂停了：读取这个文件可能需要联网。';}
 if(value?.status==='result-unverified')return '网络切换了，检查没有完成，请再试一次。';
 if(!value||!Number.isSafeInteger(value.observedAt)||value.observedAt<0)throw Error('文件记录读取失败，请刷新重试。');
 if(value.status==='read'){
  if(!digest(value.currentDigest)||!Number.isSafeInteger(value.byteLength)||value.byteLength<0||typeof value.matchesExpected!=='boolean'||typeof value.matchesContent!=='boolean')throw Error('文件记录读取失败，请刷新重试。');
  return value.matchesContent?(confirmed?'文件内容就是这次写入的结果。':'文件内容就是这次写入的结果（命令可能仍在收尾）。'):value.matchesExpected?'文件还是修改前的样子。':'文件已被其他程序改过。';
 }
 if(value.status==='changed_during_read')return '检查时文件正在被修改，请稍后再试。';
 if(value.status==='unavailable')return '现在读不到这个文件。';
 throw Error('文件记录读取失败，请刷新重试。');
}
type VerificationObservation={executionId:string;requestDigest:string;period:number;phase:'waiting'};
function verificationObservation(value:any):VerificationObservation {
 if(!value||!id(value.executionId)||!digest(value.requestDigest)||!Number.isSafeInteger(value.period)||value.period<0||value.phase!=='waiting')throw Error('文件记录读取失败，请刷新重试。');
 return value;
}
function ChangeRow({row,controller}:{row:Change;controller:ConversationController}){
 const [native,setNative]=useState<Change>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState<string>(),[error,setError]=useState<string>();
 const [observation,setObservation]=useState<VerificationObservation>();
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const current=native&&native.requestDigest===row.requestDigest&&(terminal(native)||Number(native.sequence)>=Number(row.sequence))?native:row;
 const capable=digest(row.resourceId)&&digest(row.requestDigest)&&row.namespace==='saf:'+row.resourceId&&Number.isSafeInteger(row.sequence)&&row.path.startsWith('content://');
 async function inspect(method:'document.query'|'document.verify'|'document.resumeVerification'){
  if(busy||!controller.extensionClient||!capable)return;setBusy(true);setError(undefined);setNotice(undefined);
  try{if(method==='document.resumeVerification'&&!observation)throw Error('文件记录读取失败，请刷新重试。');
   const payload={operationId:row.operationId,...(method==='document.resumeVerification'?{observationId:observation!.executionId,requestDigest:observation!.requestDigest,period:observation!.period}:{})};
   const value=await controller.extensionClient.request<any>(method,payload);const next=documentReceipt(value,current);const label=method!=='document.query'?verificationLabel(value.verification,next.scopeConfirmed):'状态已更新';if(alive.current){setNative(next);setNotice(label);if(method!=='document.query')setObservation(value.verification?.status==='waiting'?verificationObservation(value.verification.observation):undefined);}}
  catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'检查失败，请重试。');}finally{if(alive.current)setBusy(false);}
 }
 return <li>
  <div className="execution-row-title"><strong>{stateLabel(current)}</strong><span>{current.original?'原文件':'副本'}</span></div><code>{current.path}</code>
  {current.destination&&<p>重命名为：<code>{current.destination}</code></p>}
  <details><summary>技术详情</summary><code>操作 ID：{current.operationId}</code><code>命令 ID：{current.executionId??'无'}</code><code>工作区绑定：{current.bindingId}</code></details>
  {current.diff.available?<pre className="file-diff">{current.diff.text||'内容未变化'}</pre>:<p>{reasons[current.diff.reason??'']??'无法显示差异'}</p>}
  {capable&&<div className="execution-actions"><button type="button" disabled={busy} onClick={()=>void inspect('document.query')}>刷新状态</button><button type="button" disabled={busy} onClick={()=>void inspect('document.verify')}>检查文件内容</button></div>}
  {observation&&<div><p>只读取这个文件检查一次，不会修改它。</p><button type="button" disabled={busy} onClick={()=>void inspect('document.resumeVerification')}>允许这一次</button></div>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </li>;
}

/** Read-only original-file evidence. No editor or write dispatch is exposed to WebView. */
export function FileChangesPanel({controller,state}:{controller:ConversationController;state:UiState}){
 const [view,setView]=useState<{id?:string;page?:Page;loading:boolean;error?:string;limited?:boolean}>({loading:false});
 const epoch=useRef(0),selected=useRef(state.activeId);selected.current=state.activeId;
 useEffect(()=>{++epoch.current;setView({id:state.activeId,loading:false});return()=>{++epoch.current;};},[state.activeId,controller.extensionClient]);
 async function load(cursor?:string){const client=controller.extensionClient,conversation=state.activeId;if(!client||!conversation||view.loading)return;const request=++epoch.current;setView(previous=>({...previous,id:conversation,loading:true,error:undefined}));
  try{const incoming=page(await client.request('files.list',{id:conversation,...(cursor?{cursor}:{})}));if(incoming.nextCursor===cursor)throw Error('文件记录读取失败，请刷新重试。');if(request!==epoch.current||selected.current!==conversation)return;setView(previous=>{const changes=[...new Map([...(cursor?previous.page?.changes??[]:[]),...incoming.changes].map(row=>[row.operationId,row])).values()];return {id:conversation,loading:false,page:{...incoming,changes:changes.slice(0,200)},limited:changes.length>=200&&incoming.nextCursor!==null};});}
  catch(error){if(request===epoch.current&&selected.current===conversation)setView(previous=>({...previous,loading:false,error:error instanceof Error?error.message:'文件记录读取失败，请刷新重试。'}));}
 }
 const current=view.id===state.activeId?view.page:undefined;
 const changes=[...current?.changes??[],...current?.documents?.changes??[]];
 return <section className="file-changes" aria-label="文件变更">
  <div className="execution-actions"><strong>文件变更</strong><button type="button" onClick={()=>void load()} disabled={!state.activeId||state.status.phase!=='ready'||view.loading}>{view.loading?'正在加载…':'查看文件变更'}</button></div>
  {view.error&&<p role="alert" className="execution-error">{view.error}</p>}
  {current&&changes.length===0&&<p>这个会话还没有修改过文件。</p>}
  {current&&<ul className="execution-list" aria-label="本会话文件变更">{changes.map(row=><ChangeRow key={`${state.activeId}:${row.operationId}`} row={row} controller={controller}/>)}</ul>}
  {current?.nextCursor&&!view.limited&&<button type="button" disabled={view.loading} onClick={()=>void load(current.nextCursor!)}>查看更多文件变更</button>}
  {view.limited&&<p>最多显示 200 条。</p>}
  {current?.documents?.limited&&<p>只显示最近 20 条手机文件的修改。</p>}
  {current&&current.untrackedExecutions.length>0&&<details><summary>部分命令可能也改了文件</summary><p>以下命令可以修改工作区里的任何文件，无法逐个列出改动。</p><ul>{current.untrackedExecutions.map(row=><li key={row.executionId}><code>{row.executionId}</code></li>)}</ul>{current.untrackedLimited&&<p>只列出最近 20 条命令。</p>}</details>}
 </section>;
}
