import type {DataSaverCoordinator,DataSaverView} from '../data-saver';
import type {ExecutionPolicy} from '../../../runtime/src/data-saver-protocol';
import '../execution.css';
const reasons={disabled:'已关闭',unrestricted:'当前是不限流量网络',metered:'当前是按流量计费网络','network-unknown':'网络状态未知，先暂停联网操作','network-blocked':'系统限制了网络'};
function label(row:ExecutionPolicy){return row.phase==='waiting'?'等待中（省流）':row.phase==='granted'?'已临时允许':row.phase==='result-unverified'?(row.reason==='user-stopped'?'已停止，结果待确认':'网络切换后结果待确认'):row.phase==='terminal'?(row.state==='stopped'&&row.scopeConfirmed&&row.cancelReason==='network_policy'?'因切换到流量网络已停止':'已结束'):'可以运行';}
export function DataSaverPanel({policy,view}:{policy:DataSaverCoordinator;view:DataSaverView}){
 const settings=view.settings;
 return <details className="execution-panel data-saver-panel" open>
  <summary>省流 <span>{view.error?'状态未知':settings?reasons[settings.reason]:'正在读取网络状态'}</span></summary>
  <div className="execution-content">
   <label><input type="checkbox" aria-label="省流模式" checked={settings?.enabled??false} disabled={!settings||view.pending||!!view.error} onChange={event=>void policy.configure(event.target.checked)}/>省流模式</label>
   <p>使用流量时，只允许和模型对话以及本地操作；需要联网的命令会先暂停，等连上 Wi‑Fi 或你手动允许后再运行。</p>
   <button type="button" disabled={view.loading} onClick={()=>void policy.refresh(view.conversationId)}>刷新</button>
   {view.error&&<p role="alert">{view.error}</p>}
   {view.notice&&<p role="status">{view.notice}</p>}
   {!!view.operations.length&&<ul className="execution-list" aria-label="因省流暂停的操作">
    {view.operations.map(row=><li key={row.executionId} data-testid="data-saver-operation" data-phase={row.phase}>
     <strong>{label(row)}</strong><p>{row.summary}</p><code>{row.executionId}</code>
     {row.phase==='waiting'&&<><p>只允许这一条命令联网，不会关闭省流模式。</p><button type="button" disabled={view.pending||!!view.error||!row.finalDigest} onClick={()=>void policy.grant(row.executionId)}>允许这一次</button></>}
     {(row.phase==='result-unverified'||row.policyInterrupted)&&<p>网络恢复后这条命令不会自动重跑。如需继续，请重新发消息让 Agent 再做一次。</p>}
    </li>)}
   </ul>}
   {view.nextCursor&&<button type="button" disabled={view.loading} onClick={()=>void policy.refresh(view.conversationId,view.nextCursor)}>查看更多</button>}
  </div>
 </details>;
}
