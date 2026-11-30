import type {ConversationController,UiState} from '../controller';
import type {ExecutionRow,ExecutionState} from '../execution';
import '../execution.css';
import {FileChangesPanel} from './file-changes';

const labels:Record<ExecutionState,string>={queued:'排队中（等待其他写入完成）',accepted_not_started:'等待开始',starting:'正在启动',running:'运行中',stop_requested:'正在取消…',stopped:'已停止',not_started:'未运行',completed:'已完成',unknown:'状态未知'};
function label(row:ExecutionRow){return row.state==='queued'?labels.queued:row.source==='application'?'暂时联系不上 Termux':labels[row.state];}
export function ExecutionPanel({controller,state}:{controller:ConversationController;state:UiState}){
  const execution=state.execution??controller.execution.view();
  const rows=execution.conversationId===state.activeId?execution.rows:[];
  return <details className="execution-panel" open>
    <summary>命令 <span>{execution.connecting?'正在连接 Termux…':execution.connected?'Termux 已连接':'需要时自动连接 Termux'}</span></summary>
    <div className="execution-content">
      <div className="execution-actions">
        <button type="button" onClick={()=>controller.showPage('termux')}>Termux 设置</button>
        {state.activeId&&<button type="button" onClick={()=>void controller.execution.refresh(state.activeId!)} disabled={execution.loading||state.status.phase!=='ready'}>{execution.loading?'正在加载…':'查看本会话的命令'}</button>}
      </div>
      {execution.notice&&<p className="execution-notice" role="status">{execution.notice}</p>}
      {execution.error&&<p className="execution-error" role="alert">{execution.error}</p>}
      {rows.length>0&&<ul className="execution-list" aria-label="本会话的命令">
        {rows.map(row=><li key={row.executionId} data-testid="execution-row" data-state={row.state}>
          <div className="execution-row-title"><strong>{label(row)}</strong>{typeof row.exitCode==='number'&&<span>退出码 {row.exitCode}</span>}{row.captureIncomplete&&<span className="execution-warning">输出不完整</span>}</div>
          <code>{row.executionId}</code>
          <div className="execution-actions">
            <button type="button" disabled={execution.pending.includes(row.executionId)} onClick={()=>void controller.execution.query(row.executionId)}>查看最新状态</button>
            {!['completed','stopped','not_started'].includes(row.state)&&<button type="button" disabled={execution.pending.includes(row.executionId)} onClick={()=>void controller.execution.cancel(row.executionId)}>取消</button>}
          </div>
        </li>)}
      </ul>}
      {execution.nextCursor&&!execution.limited&&<button type="button" className="execution-more" disabled={execution.loading} onClick={()=>void controller.execution.loadMore()}>查看更多</button>}
      {execution.limited&&<p>最多显示 1000 条命令。</p>}
      <FileChangesPanel controller={controller} state={state}/>
    </div>
  </details>;
}
