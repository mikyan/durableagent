import type {InputSelection} from '../../../runtime/src/input-protocol';
import type {ConversationController,UiState} from '../controller';

const preparation:Record<InputSelection['preparation']['state'],string>={selected:'待处理',preparing:'处理中…',ready:'已就绪','source-unavailable':'无法读取文件',unsupported:'不支持此格式','budget-exceeded':'文件太大',failed:'处理失败'};
const source={available:'',unavailable:'文件已无法访问',unknown:''};
export const bytes=(value:number)=>value>=1024*1024?`${(value/1024/1024).toFixed(1)} MB`:value>=1024?`${(value/1024).toFixed(1)} KB`:`${value} B`;
export function DraftAttachments({controller,state}:{controller:ConversationController;state:UiState}){
  const draft=state.draft;if(!draft?.selections.length)return null;
  return <section className="draft-attachments" aria-label="待发送的附件"><p className="attachment-disclosure">附件在点击发送后才会交给模型。</p><div className="attachment-list">{draft.selections.map(item=><article className="attachment-card" key={item.id} data-testid="draft-attachment" data-selection-id={item.id}>
    <div className="attachment-title"><strong>{item.source.name}</strong><button type="button" className="text-button" aria-label={`移除 ${item.source.name}`} disabled={draft.busy} onClick={()=>controller.removeAttachment(item.id)}>移除</button></div>
    <div className="attachment-meta">{item.source.mimeType}{item.source.byteLength!==undefined?` · ${bytes(item.source.byteLength)}`:''}</div>
    <div className="attachment-states"><span><span data-testid="attachment-source" data-state={item.source.access}>{source[item.source.access]}</span></span><span data-testid="attachment-preparation" data-state={item.preparation.state}>{preparation[item.preparation.state]}</span></div>
    {draft.preparingIds.includes(item.id)&&item.preparation.state==='selected'&&<p role="status" data-testid="attachment-request">正在处理…</p>}
    {draft.preparationErrors[item.id]&&<p role="status">{draft.preparationErrors[item.id]}</p>}
    {draft.observingIds.includes(item.id)&&<div className="attachment-meta">处理中…</div>}
    {item.preparation.reason&&<p role="status">{item.preparation.reason}</p>}
    {item.preparation.representation?<div className="attachment-meta">将发送 {bytes(item.preparation.representation.byteLength)}{item.preparation.representation.width?` · ${item.preparation.representation.width} × ${item.preparation.representation.height}`:''}{item.preparation.representation.transformation?` · ${item.preparation.representation.transformation}`:''}</div>:<div className="attachment-meta">处理完成后才能发送。</div>}
    {item.preparation.state!=='ready'&&item.preparation.state!=='preparing'&&<button type="button" className="text-button" disabled={draft.busy||draft.preparingIds.includes(item.id)} onClick={()=>void controller.prepareAttachment(item.id)}>处理</button>}
  </article>)}</div><button type="button" className="text-button" onClick={()=>void controller.refreshDraft()}>刷新附件</button></section>;
}
