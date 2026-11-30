import {useEffect,useState,type FormEvent} from 'react';
import {PROJECTS_EXTENSION,type PositionState,type ProjectRecord,type WorkspaceView} from '../../../runtime/src/project-protocol';
import type {ConversationController,UiState} from '../controller';
import {positionLabels} from '../project-view';
import '../models.css';
import '../projects.css';

export function Position({position,testId}:{position:PositionState;testId?:string}){return <div className="project-position" data-testid={testId} data-state={position.state}><strong>{positionLabels[position.state]}</strong>{position.reason&&<span>{position.reason}</span>}</div>;}
function ProjectCard({project,workspace,disabled,controller}:{project:ProjectRecord;workspace?:WorkspaceView;disabled:boolean;controller:ConversationController}){
  const [name,setName]=useState(project.name);useEffect(()=>setName(project.name),[project.name]);
  return <article className="project-card" data-testid="project-card" data-project-id={project.id}><h3>{project.name}</h3><p>{workspace?.name??'工作区加载失败'}</p><form onSubmit={event=>{event.preventDefault();void controller.renameProject(project.id,name.trim());}}><label>项目名称<input data-testid="project-rename" value={name} onChange={event=>setName(event.target.value)} required maxLength={100} disabled={disabled}/></label><button className="secondary-button" data-testid="project-rename-apply" disabled={disabled||!name.trim()||name.trim()===project.name}>保存名称</button></form></article>;
}
function WorkspaceCard({workspace,disabled,controller}:{workspace:WorkspaceView;disabled:boolean;controller:ConversationController}){
  const [name,setName]=useState(workspace.name),[path,setPath]=useState(workspace.path);
  useEffect(()=>{setName(workspace.name);setPath(workspace.path);},[workspace.name,workspace.path]);
  const changed=name.trim()!==workspace.name||path.trim()!==workspace.path;
  return <article className="project-card" data-testid="workspace-card" data-workspace-id={workspace.id}><h3>{workspace.name}</h3><p className="workspace-path">{workspace.path}</p><Position position={workspace.position}/><p className="settings-hint">Termux 路径：{workspace.environment} {workspace.version}</p><details><summary>修改工作区</summary><form onSubmit={event=>{event.preventDefault();void controller.updateWorkspace(workspace.id,{...(name.trim()!==workspace.name?{name:name.trim()}:{}),...(path.trim()!==workspace.path?{path:path.trim()}:{})});}}><label>工作区名称<input data-testid="workspace-rename" value={name} onChange={event=>setName(event.target.value)} required maxLength={100} disabled={disabled}/></label><label>新的目录位置<input data-testid="workspace-path-edit" value={path} onChange={event=>setPath(event.target.value)} required autoCapitalize="none" spellCheck={false} disabled={disabled}/></label><p className="settings-hint">使用这个工作区的所有会话都会受影响。如果还有命令正在这个目录里运行，暂时不能修改。</p><button className="secondary-button" data-testid="workspace-update" disabled={disabled||!changed||!name.trim()||!path.trim()}>保存</button></form></details></article>;
}
export default function ProjectSettings({controller,state}:{controller:ConversationController;state:UiState}){
  const catalog=state.projects,selection=catalog?.selection&&catalog.selection.id===state.activeId?catalog.selection:undefined;
  const [projectName,setProjectName]=useState(''),[workspaceId,setWorkspaceId]=useState('default'),[workspaceName,setWorkspaceName]=useState(''),[path,setPath]=useState('');
  const [choice,setChoice]=useState(selection?.projectId??'');useEffect(()=>setChoice(selection?.projectId??''),[state.activeId,selection?.projectId]);
  const supported=state.status.extensions.includes(PROJECTS_EXTENSION.id),disabled=!supported||!catalog||state.status.phase!=='ready'||!!state.projectsPending||!!state.projectsLoading||!!state.projectsUnconfirmed;
  const currentProject=catalog?.projects.find(item=>item.id===selection?.projectId),currentWorkspace=catalog?.workspaces.find(item=>item.id===selection?.workspaceId);
  async function addProject(event:FormEvent){event.preventDefault();if(await controller.createProject({name:projectName.trim(),workspaceId}))setProjectName('');}
  async function addWorkspace(event:FormEvent){event.preventDefault();if(await controller.createWorkspace({name:workspaceName.trim(),path:path.trim()})){setWorkspaceName('');setPath('');}}
  return <div className="settings-scroll" data-testid="project-settings"><div className="settings-content">
    <p className="cloud-disclosure">项目用来归类会话；工作区是 Termux 里的一个文件夹，Agent 在这里读写文件。多个会话可以共用一个工作区。</p>
    <div className="settings-status">{state.projectsLoading&&<span role="status">正在加载…</span>}<button className="text-button" data-testid="refresh-projects" disabled={!!state.projectsLoading||!!state.projectsPending||state.status.phase!=='ready'} onClick={()=>void controller.loadProjects()}>刷新</button></div>
    {state.projectsError&&<p className="settings-error" role="alert">{state.projectsError}</p>}{state.projectsNotice&&<p className="settings-notice" role="status">{state.projectsNotice}</p>}
    {state.projectsUnconfirmed&&<p className="settings-hint">不确定刚才的修改有没有保存。<button className="secondary-button" data-testid="retry-project-change" disabled={!!state.projectsPending||state.status.phase!=='ready'} onClick={()=>void controller.retryProjectChange()}>检查一下</button></p>}
    {!supported&&<p className="settings-error">项目功能暂时不可用。</p>}
    <section className="settings-section"><h2>当前会话</h2>{state.activeId?<>
      <p data-testid="current-project">项目：{selection?(currentProject?.name??'未关联项目'):'正在读取'}</p><p data-testid="current-workspace">工作区：{currentWorkspace?.name??'正在读取'}</p>
      {currentWorkspace&&<p className="workspace-path" data-testid="current-workspace-path">{currentWorkspace.path}</p>}{selection&&<Position position={selection.position} testId="current-position"/>}
      <form className="project-selection" onSubmit={event=>{event.preventDefault();void controller.selectProject(choice||null);}}><label>当前会话项目<select data-testid="conversation-project" value={choice} onChange={event=>setChoice(event.target.value)} disabled={disabled||!selection}><option value="">未关联项目 · 默认工作区</option>{catalog?.projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}</select></label><button className="secondary-button" data-testid="conversation-project-apply" disabled={disabled||!selection||choice===(selection.projectId??'')}>应用到当前会话</button></form>
      <p className="settings-hint">如果修改被拒绝，请等会话里的任务结束后再试。</p>
    </>:<p className="settings-hint">打开一个会话后可以给它选择项目。不选也没关系，会使用默认工作区。</p>}</section>
    <section className="settings-section"><h2>项目</h2>{!catalog?.projects.length&&<p className="settings-empty">还没有项目。不建项目也可以直接聊天。</p>}{catalog?.projects.map(project=><ProjectCard key={project.id} project={project} workspace={catalog.workspaces.find(item=>item.id===project.workspaceId)} disabled={disabled} controller={controller}/>)}
      <form className="connection-form" onSubmit={event=>void addProject(event)}><label>新项目名称<input data-testid="project-name" value={projectName} onChange={event=>setProjectName(event.target.value)} maxLength={100} required disabled={disabled}/></label><label>项目工作区<select data-testid="project-workspace" value={workspaceId} onChange={event=>setWorkspaceId(event.target.value)} disabled={disabled}>{catalog?.workspaces.map(workspace=><option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label><button className="primary-button" data-testid="project-create" disabled={disabled||!projectName.trim()||!catalog?.workspaces.some(item=>item.id===workspaceId)}>添加项目</button></form>
    </section>
    <section className="settings-section"><h2>工作区</h2><p className="settings-hint">填写的是 Termux 里的文件夹路径，需要事先存在；这里不会帮你创建。</p>{catalog?.workspaces.map(workspace=><WorkspaceCard key={workspace.id} workspace={workspace} disabled={disabled} controller={controller}/>)}
      <form className="connection-form" onSubmit={event=>void addWorkspace(event)}><label>新工作区名称<input data-testid="workspace-name" value={workspaceName} onChange={event=>setWorkspaceName(event.target.value)} maxLength={100} required disabled={disabled}/></label><label>工作区目录<input data-testid="workspace-path" value={path} onChange={event=>setPath(event.target.value)} placeholder="例如 /data/data/com.termux/files/home/project" autoCapitalize="none" spellCheck={false} required disabled={disabled}/></label><button className="primary-button" data-testid="workspace-create" disabled={disabled||!workspaceName.trim()||!path.trim()}>添加工作区</button></form>
    </section>
  </div></div>;
}
