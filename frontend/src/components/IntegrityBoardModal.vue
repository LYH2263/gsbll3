<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { Modal, Table, Button, Tag, message, Popconfirm } from 'ant-design-vue';
import {
  DownloadOutlined, ReloadOutlined, ExclamationCircleOutlined, CheckCircleOutlined,
} from '@ant-design/icons-vue';
import { useIntegrityFeed } from '@/composables/useIntegrityFeed';
import { getSystemConfig, settleSession } from '@/api';

const props = defineProps({
  open: Boolean,
  examId: { type: [String, Number], required: true },
});

const emit = defineEmits(['update:open']);

const pollSec = ref(20);
const settling = ref(false);
const settled = ref(false);

const {
  students, loading, refresh, startPolling, stopPolling, forceSubmit, exportCsv,
} = useIntegrityFeed(props.examId, pollSec);

onMounted(async () => {
  try {
    const cfg = await getSystemConfig();
    const v = cfg.data?.integrityPollSec;
    if (v && Number.isInteger(v) && v > 0) {
      pollSec.value = v;
    }
  } catch (_) { /* keep default 20 (IG-CFG-012) */ }
  startPolling();
});

onUnmounted(() => {
  stopPolling();
});

const close = () => emit('update:open', false);

const handleForceSubmit = async (record) => {
  try {
    await forceSubmit(record.studentId);
    message.success(`已强制结束 ${record.fullName || record.username} 的考试`);
  } catch (e) {
    message.error('强制结束失败');
  }
};

const handleExport = async () => {
  try {
    await exportCsv();
  } catch (e) {
    message.error('导出失败');
  }
};

/**
 * Teacher-initiated exam settlement (SM-4 / SM-5).
 * Reuses the backend settleSession endpoint which delegates to IntegrityScorer
 * for highRiskCount (SM-6) and writes only the settled flag (SM-2).
 */
const handleSettle = () => {
  Modal.confirm({
    title: '确认结算',
    content: '确认结算后不可恢复，是否继续？',
    okText: '确认结算',
    cancelText: '取消',
    okType: 'danger',
    onOk: async () => {
      try {
        settling.value = true;
        const res = await settleSession(props.examId);
        settled.value = true;
        const d = res.data || {};
        message.success('本场考试已结算');
        Modal.info({
          title: '结算完成',
          content: `共 ${d.totalStudents || 0} 人，心跳强制收卷 ${d.heartbeatForcedCount || 0} 人，教师强制收卷 ${d.proctorForcedCount || 0} 人，高风险 ${d.highRiskCount || 0} 人。`,
        });
      } catch (e) {
        message.error('结算失败，请稍后重试');
      } finally {
        settling.value = false;
      }
    },
  });
};

const riskColor = (score) => {
  if (score >= 70) return '#f5222d';
  if (score >= 40) return '#faad14';
  return '#52c41a';
};

const tagColor = (label) => {
  if (label === '高风险') return 'red';
  if (label === '关注') return 'orange';
  return 'green';
};
</script>

<template>
  <Modal
    :open="open"
    title="诚信看板"
    width="900px"
    :footer="null"
    @cancel="close"
  >
    <div class="integrity-toolbar">
      <Button @click="refresh" :loading="loading">
        <ReloadOutlined /> 刷新
      </Button>
      <Button @click="handleExport" style="margin-left: 8px;">
        <DownloadOutlined /> 导出 CSV
      </Button>
      <Button
        type="primary"
        :loading="settling"
        :disabled="settled"
        style="margin-left: 8px;"
        @click="handleSettle"
      >
        <CheckCircleOutlined /> {{ settled ? '已结算' : '确认结算' }}
      </Button>
      <span class="integrity-hint">刷新间隔：{{ pollSec }} 秒</span>
    </div>

    <Table
      v-if="students.length > 0"
      :columns="[]"
      :data-source="students"
      :pagination="false"
      :loading="loading"
      size="small"
      row-key="submissionId"
      :scroll="{ y: 400 }"
    >
      <template #columns>
        <a-table-column title="学号" data-index="username" :width="120" />
        <a-table-column title="姓名" data-index="fullName" :width="120" />
        <a-table-column title="切屏次数" data-index="tabSwitchCount" :width="90" align="center" />
        <a-table-column title="心跳失败次数" data-index="heartbeatFailCount" :width="120" align="center" />
        <a-table-column title="风险分" data-index="riskScore" :width="80" align="center">
          <template #default="{ text }">
            <span :style="{ color: riskColor(text), fontWeight: 600 }">{{ text }}</span>
          </template>
        </a-table-column>
        <a-table-column title="状态" data-index="statusLabel" :width="90" align="center">
          <template #default="{ text }">
            <Tag :color="tagColor(text)">{{ text }}</Tag>
          </template>
        </a-table-column>
        <a-table-column title="操作" key="action" :width="160" align="center">
          <template #default="{ record }">
            <Popconfirm
              :title="`确认强制结束 ${record.fullName || record.username} 的考试？`"
              ok-text="确认"
              cancel-text="取消"
              @confirm="handleForceSubmit(record)"
            >
              <Button type="primary" danger size="small">强制结束该生</Button>
            </Popconfirm>
          </template>
        </a-table-column>
      </template>
    </Table>

    <div v-else class="integrity-empty">
      <ExclamationCircleOutlined style="font-size: 32px; color: #bfbfbf;" />
      <p>当前无风险考生</p>
    </div>
  </Modal>
</template>

<style scoped>
.integrity-toolbar {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
}
.integrity-hint {
  margin-left: auto;
  color: #8c8c8c;
  font-size: 12px;
}
.integrity-empty {
  padding: 60px 0;
  text-align: center;
  color: #8c8c8c;
}
.integrity-empty p {
  margin-top: 12px;
  font-size: 14px;
}
</style>
