import type {PositionState} from '../../runtime/src/project-protocol';
export const positionLabels:Record<PositionState['state'],string>={available:'目录可用',unverified:'目录还没检查',missing:'目录不存在',revoked:'目录没有访问权限','environment-changed':'Termux 环境变了',ambiguous:'无法确认是哪个目录'};
