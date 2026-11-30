import {useEffect,useRef,useState} from 'react';
import type {OriginalResource,OriginalResourcePage} from '../../../runtime/src/document-protocol';
import type {TimelineClient} from './timeline';
import '../documents.css';

function resource(value:OriginalResource):OriginalResource {
 if(!value||value.protocol!==1||value.original!==true||value.source!=='saf'||!/^[a-f0-9]{64}$/.test(value.resourceId)||value.namespace!=='saf:'+value.resourceId||typeof value.uri!=='string'||!value.uri.startsWith('content://')||typeof value.displayName!=='string'||typeof value.mimeType!=='string'||!['available','permission_required','not_found','unavailable'].includes(value.availability)||!value.grant||[value.grant.read,value.grant.write,value.grant.persistedRead,value.grant.persistedWrite].some(flag=>typeof flag!=='boolean'))throw Error('文件信息读取失败，请重试。');
 return value;
}
const access=(row:OriginalResource)=>row.freshness&&row.freshness!=='not-observed'?'上次检查时的状态':row.availability!=='available'?(row.reason??'文件当前无法访问。'):row.grant.write?'可读写':'只读';

/** Native selection/observation works independently from the model's event loop. */
export function DocumentsPanel({client}:{client?:TimelineClient}) {
 const [rows,setRows]=useState<OriginalResource[]>([]),[cursor,setCursor]=useState<string|null>(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<string>(),[notice,setNotice]=useState<string>();
 const epoch=useRef(0),active=useRef(false);
 useEffect(()=>{++epoch.current;active.current=false;setRows([]);setCursor(null);setLoaded(false);setBusy(false);setError(undefined);setNotice(undefined);return()=>{++epoch.current;};},[client]);
 async function load(more=false){
  if(!client||active.current||more&&!cursor)return;const generation=epoch.current;active.current=true;setBusy(true);setError(undefined);
  try{const page=await client.request<OriginalResourcePage>('document.list',more?{cursor}:{});
   if(!Array.isArray(page?.resources)||page.resources.length>20||page.nextCursor!==null&&(typeof page.nextCursor!=='string'||!/^[a-f0-9]{64}$/.test(page.nextCursor)||more&&page.nextCursor===cursor))throw Error('文件列表读取失败，请重试。');
   const incoming=page.resources.map(resource);if(generation!==epoch.current)return;
   setRows(previous=>[...new Map([...(more?previous:[]),...incoming].map(row=>[row.resourceId,row])).values()].slice(0,200));setCursor(page.nextCursor);setLoaded(true);
  }catch(reason){if(generation===epoch.current)setError(reason instanceof Error?reason.message:'文件列表暂时无法读取。');}
  finally{if(generation===epoch.current){active.current=false;setBusy(false);}}
 }
 async function select(){
  if(!client||active.current)return;const generation=epoch.current;active.current=true;setBusy(true);setError(undefined);setNotice(undefined);
  try{const selected=resource(await client.request<OriginalResource>('document.select',{},180000));if(generation!==epoch.current)return;
   setRows(previous=>[selected,...previous.filter(row=>row.resourceId!==selected.resourceId)].slice(0,200));setLoaded(true);setNotice('已添加。在会话里告诉 Agent 要处理哪个文件即可。');
  }catch(reason){if(generation===epoch.current)setError(reason instanceof Error?reason.message:'没有确认是否选择成功，请刷新列表看看。');}
  finally{if(generation===epoch.current){active.current=false;setBusy(false);}}
 }
 async function observe(row:OriginalResource,resume=false){
  if(!client||active.current)return;const generation=epoch.current;active.current=true;setBusy(true);setError(undefined);
  try{const pending=row.observation;if(resume&&!pending)throw Error('文件状态读取失败，请重试。');
   const value=resource(await client.request<OriginalResource>(resume?'document.resumeObservation':'document.describe',resume?{resourceId:row.resourceId,operationId:pending!.executionId,requestDigest:pending!.requestDigest,period:pending!.period}:{resourceId:row.resourceId}));
   if(generation!==epoch.current)return;setRows(previous=>previous.map(item=>item.resourceId===value.resourceId?value:item));
  }catch(reason){if(generation===epoch.current)setError(reason instanceof Error?reason.message:'文件状态读取失败，请重试。');}
  finally{if(generation===epoch.current){active.current=false;setBusy(false);}}
 }
 return <details className="original-documents" onToggle={event=>{if(event.currentTarget.open&&!loaded)void load();}}>
  <summary>手机文件{rows.length?` · ${rows.length} 个`:''}</summary>
  <div className="original-document-body"><p>选择手机里要让 Agent 处理的文件。修改会直接保存到原文件；只有 Agent 读取时，内容才会发给模型。</p>
   <div className="original-document-actions"><button type="button" data-testid="select-original-document" disabled={!client||busy} onClick={()=>void select()}>添加文件</button><button type="button" disabled={!client||busy} onClick={()=>void load()}>刷新</button></div>
   {busy&&<p role="status">处理中…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {loaded&&!rows.length&&!busy&&<p>还没有添加文件。</p>}
   {rows.map(row=><article key={row.resourceId} data-testid="original-document"><strong>{row.displayName}</strong><p>{access(row)}</p>{row.observation?.phase==='waiting'&&<><p>省流模式下暂停了：读取这个文件可能需要联网。</p><button type="button" disabled={busy} onClick={()=>void observe(row,true)}>允许这一次</button></>}{row.observation?.phase==='result-unverified'&&<p>网络切换了，请重新检查这个文件。</p>}<button type="button" disabled={busy} onClick={()=>void observe(row)}>检查文件</button><code title="文件位置">{row.uri}</code><small>{row.mimeType}{typeof row.byteLength==='number'?` · ${row.byteLength} 字节`:''}{row.grant.read&&!row.grant.persistedRead?' · 重启应用后可能需要重新添加':''}{row.grant.write&&!row.grant.persistedWrite?' · 写入权限是临时的':''}</small></article>)}
   {cursor&&rows.length<200&&<button type="button" disabled={busy} onClick={()=>void load(true)}>加载更多</button>}
   {cursor&&rows.length>=200&&<p>最多显示 200 个文件。</p>}
  </div>
 </details>;
}
