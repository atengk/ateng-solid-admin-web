import { computed, ref } from 'vue';
import { getRecipientOptions } from '../api/workflow';
import type {
  StarterSelectableNodeVO,
  WorkflowDeptOptionVO,
  WorkflowRoleOptionVO,
  WorkflowUserOptionVO,
} from '../api/types';

/**
 * 工作流统一非敏感选人选项组合式管理（复用 /admin/ext/workflow/recipients/options，零隐私 PII）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

const cachedDepartments = ref<WorkflowDeptOptionVO[]>([]);
const cachedRoles = ref<WorkflowRoleOptionVO[]>([]);
const cachedUsers = ref<WorkflowUserOptionVO[]>([]);
const loadedFlag = ref(false);
let pendingLoad: Promise<void> | null = null;

function flattenDepts(nodes: readonly WorkflowDeptOptionVO[]): WorkflowDeptOptionVO[] {
  const result: WorkflowDeptOptionVO[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children?.length) {
      result.push(...flattenDepts(node.children));
    }
  }
  return result;
}

/**
 * 清理共享选人缓存（切换工作租户或测试重置时调用）。
 */
export function resetWorkflowRecipientsCache(): void {
  cachedDepartments.value = [];
  cachedRoles.value = [];
  cachedUsers.value = [];
  loadedFlag.value = false;
  pendingLoad = null;
}

export function useWorkflowRecipients() {
  const loading = ref(false);

  const flatDepartments = computed<WorkflowDeptOptionVO[]>(() =>
    flattenDepts(cachedDepartments.value),
  );

  const userMap = computed<Map<string, WorkflowUserOptionVO>>(() => {
    const map = new Map<string, WorkflowUserOptionVO>();
    for (const user of cachedUsers.value) {
      map.set(user.userId, user);
    }
    return map;
  });

  const deptMap = computed<Map<string, WorkflowDeptOptionVO>>(() => {
    const map = new Map<string, WorkflowDeptOptionVO>();
    for (const dept of flatDepartments.value) {
      map.set(dept.id, dept);
    }
    return map;
  });

  const roleMap = computed<Map<string, WorkflowRoleOptionVO>>(() => {
    const map = new Map<string, WorkflowRoleOptionVO>();
    for (const role of cachedRoles.value) {
      map.set(role.id, role);
    }
    return map;
  });

  async function ensureLoaded(force = false): Promise<void> {
    if (loadedFlag.value && !force) {
      return;
    }
    if (pendingLoad && !force) {
      return pendingLoad;
    }
    loading.value = true;
    const task = (async () => {
      try {
        const res = await getRecipientOptions({ limit: 200 });
        cachedDepartments.value = res.departments ?? [];
        cachedRoles.value = res.roles ?? [];
        cachedUsers.value = res.users ?? [];
        loadedFlag.value = true;
      } finally {
        loading.value = false;
        pendingLoad = null;
      }
    })();
    pendingLoad = task;
    return task;
  }

  async function searchUsers(keyword: string): Promise<WorkflowUserOptionVO[]> {
    const res = await getRecipientOptions({
      keyword: keyword.trim() || undefined,
      limit: 50,
    });
    const merged = new Map<string, WorkflowUserOptionVO>();
    for (const u of cachedUsers.value) {
      merged.set(u.userId, u);
    }
    for (const u of res.users ?? []) {
      merged.set(u.userId, u);
    }
    cachedUsers.value = Array.from(merged.values());
    return res.users ?? [];
  }

  function formatUserLabel(userId: string): string {
    const matched = userMap.value.get(userId);
    if (!matched) {
      return `#${userId}`;
    }
    return matched.nickname ? `${matched.nickname} (${matched.username})` : matched.username;
  }

  function formatDeptLabel(deptId: string): string {
    return deptMap.value.get(deptId)?.deptName ?? `#${deptId}`;
  }

  function formatRoleLabel(roleId: string): string {
    return roleMap.value.get(roleId)?.roleName ?? `#${roleId}`;
  }

  /**
   * 依据节点 STARTER_SELECT 候选规则过滤可选在职人员列表（DEPT 含下级子部门）。
   */
  function filterStarterCandidates(node: StarterSelectableNodeVO): WorkflowUserOptionVO[] {
    const ids = node.candidateIds ?? [];
    if (ids.length === 0) {
      return cachedUsers.value;
    }
    const idSet = new Set(ids);
    const type = (node.candidateType ?? 'USER').toUpperCase();
    if (type === 'USER') {
      return cachedUsers.value.filter(u => idSet.has(u.userId));
    }
    if (type === 'DEPT') {
      const allowedDeptIds = new Set<string>(idSet);
      const allDepts = flatDepartments.value;
      let expanded = true;
      while (expanded) {
        expanded = false;
        for (const dept of allDepts) {
          if (allowedDeptIds.has(dept.parentId) && !allowedDeptIds.has(dept.id)) {
            allowedDeptIds.add(dept.id);
            expanded = true;
          }
        }
      }
      return cachedUsers.value.filter(u => u.deptId != null && allowedDeptIds.has(u.deptId));
    }
    // ROLE 类型服务端执行最终交集强校验，前端展示全量在职成员并显式标注角色限制
    return cachedUsers.value;
  }

  return {
    loading,
    departments: cachedDepartments,
    roles: cachedRoles,
    users: cachedUsers,
    flatDepartments,
    ensureLoaded,
    searchUsers,
    formatUserLabel,
    formatDeptLabel,
    formatRoleLabel,
    filterStarterCandidates,
  };
}
