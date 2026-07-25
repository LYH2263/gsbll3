<script setup>
/**
 * 教师诚信看板 (IG-1)。可读列表 + 风险分，数据来自切屏与第二轮心跳失败计数，
 * 不重做心跳 (IG-APP-051)。轮询默认 20 秒、可由 exam.integrity.poll.sec 覆盖
 * (IG-APP-004 / IG-CFG-012)。「强制结束该生考试」复用第一轮锁定的强制交卷入口
 * (IG-APP-074)，不另写提交函数。
 */
import { ref, watch, computed, onUnmounted } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { getIntegrityFeed, exportIntegrityFeed, proctorForceSubmit, settleSession } from '@/api';
import { useConfigStore } from '@/stores/config';

const props = defineProps({
  open: { type: Boolean, default: false },
  examId: { type: [Number, String], default: null },
});
const emit = defineEmits(['update:open', 'settled']);

const configStore = useConfigStore();
const feed = ref([]);
const loading = ref(false);
const pollTimer = ref(null);

// 教师端告警行列（学号/切屏/心跳失败/风险分/状态）(IG-UI-013)
const columns = [
  { title: '学号', dataIndex: 'username', key: 'username' },
  { title: '切屏次数', dataIndex: 'tabSwitchCount', key: 'tabSwitchCount' },
  { title: '心跳失败次数', dataIndex: 'heartbeatFailCount', key: 'heartbeatFailCount' },
  { title: '风险分', dataIndex: 'riskScore', key: 'riskScore' },
  { title: '状态', dataIndex: 'statusLabel', key: 'statusLabel' },
  { title: '操作', key: 'action' },
];

/**
 * 拉取一次诚信 feed。
 */
const fetchFeed = async () => {
  if (!props.examId) return;
  loading.value = true;
  try {
    const res = await getIntegrityFeed(props.examId);
    feed.value = res.data || [];
  } catch (e) {
    // 拦截器已提示；此处静默避免轮询刷屏
  } finally {
    loading.value = false;
  }
};

/**
 * 启动轮询（间隔来自 config store，非正整数已在 store 回退 20）。
 */
const startPolling = () => {
  fetchFeed();
  const sec = configStore.integrityPollSec > 0 ? configStore.integrityPollSec : 20;
  pollTimer.value = setInterval(fetchFeed, sec * 1000);
};

/**
 * 停止轮询。
 */
const stopPolling = () => {
  clearInterval(pollTimer.value);
  pollTimer.value = null;
};

watch(() => props.open, (v) => {
  if (v) startPolling();
  else stopPolling();
});

onUnmounted(stopPolling);

/**
 * 风险分对应的行样式类 (IG-APP-029 阈值：40 关注 / 70 高风险)。
 * @param {string} label 状态文案
 * @returns {string} 标签色
 */
const tagColor = (label) => {
  if (label === '高风险') return 'red';
  if (label === '关注') return 'orange';
  return 'green';
};

/**
 * 教师强制结束该生考试：复用第一轮锁定的强制交卷入口 (IG-APP-074)。
 * @param {Object} record 告警行
 */
const handleForceSubmit = (record) => {
  Modal.confirm({
    title: '强制结束该生考试',
    content: `确定强制结束 ${record.username} 的考试并立即交卷吗？此操作将记录监考日志。`,
    okText: '强制结束',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      try {
        await proctorForceSubmit(props.examId, record.username);
        message.success(`已强制结束 ${record.username} 的考试`);
        fetchFeed();
      } catch (e) {
        message.error('强制结束失败');
      }
    },
  });
};

/**
 * 导出诚信摘要 CSV：integrity-{examId}.csv (IG-EXPORT-005)。
 */
const handleExport = async () => {
  try {
    const res = await exportIntegrityFeed(props.examId);
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `integrity-${props.examId}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  } catch (e) {
    message.error('导出失败');
  }
};

const closeModal = () => emit('update:open', false);

/**
 * 考后结算 (SM-4)：二次确认后调用 settle-session。成功提示固定「本场考试已结算」，
 * 失败中文提示 (SM-5)。结算仅写收场状态，不改任何学生得分/评语 (SM-2)。
 */
const settling = ref(false);
const handleSettle = () => {
  Modal.confirm({
    title: '确认结算本场考试',
    content: '确认结算后不可恢复，请确认所有阅卷与复核均已完成。',
    okText: '确认结算',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      settling.value = true;
      try {
        const res = await settleSession(props.examId);
        const s = res.data || {};
        message.success('本场考试已结算');
        Modal.info({
          title: '结算摘要',
          content: `应结算考生 ${s.totalStudents} 人；心跳强制交卷 ${s.heartbeatForcedCount} 人；教师强制结束 ${s.proctorForcedCount} 人；高风险 ${s.highRiskCount} 人。`,
        });
        emit('settled', props.examId);
      } catch (e) {
        message.error('结算失败，请稍后重试');
      } finally {
        settling.value = false;
      }
    },
  });
};

const hasRows = computed(() => feed.value.length > 0);
</script>

<template>
  <a-modal
    :open="props.open"
    title="诚信看板"
    width="920px"
    :footer="null"
    @cancel="closeModal"
  >
    <div class="integrity-toolbar">
      <span class="poll-hint">每 {{ configStore.integrityPollSec }} 秒自动刷新</span>
      <div class="toolbar-actions">
        <a-button size="small" @click="fetchFeed" :loading="loading">立即刷新</a-button>
        <a-button size="small" type="primary" ghost @click="handleExport">导出 CSV</a-button>
        <a-button size="small" type="primary" danger :loading="settling" @click="handleSettle">确认结算</a-button>
      </div>
    </div>

    <!-- 无告警时展示占位，不留空白表 (IG-UX-018) -->
    <a-empty v-if="!hasRows && !loading" description="当前无风险考生" />

    <a-table
      v-else
      :columns="columns"
      :data-source="feed"
      :row-key="(r) => r.username"
      :pagination="false"
      :loading="loading"
      size="middle"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'statusLabel'">
          <a-tag :color="tagColor(record.statusLabel)">{{ record.statusLabel }}</a-tag>
        </template>
        <template v-else-if="column.key === 'action'">
          <a-button type="link" danger size="small" @click="handleForceSubmit(record)">
            强制结束该生考试
          </a-button>
        </template>
      </template>
    </a-table>
  </a-modal>
</template>

<style scoped>
.integrity-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.poll-hint {
  font-size: 12px;
  color: #8c8c8c;
}
.toolbar-actions {
  display: flex;
  gap: 8px;
}
</style>
