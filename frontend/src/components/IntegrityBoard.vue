<script setup>
import { ref, onMounted, onUnmounted, computed, h } from 'vue';
import { getIntegrityFeed, exportIntegrityCsv, proctorForceSubmit, settleExamSession } from '@/api';
import { message, Modal, Button, Table, Tag, Space } from 'ant-design-vue';

const props = defineProps({
  examId: { type: [Number, String], required: true },
  pollSec: { type: Number, default: 20 },
});

const emit = defineEmits(['close', 'forced', 'settled']);

/** @type {import('vue').Ref<Array>} */
const items = ref([]);
const loading = ref(false);
const forcingId = ref(null);
const settling = ref(false);
const settled = ref(false);
let pollTimer = null;

/**
 * 风险分→状态颜色，阈值 40 关注 / 70 高风险（IG-APP-029）。
 */
const statusColor = (label) => {
  if (label === '高风险') return 'red';
  if (label === '关注') return 'orange';
  return 'green';
};

/**
 * 拉取诚信看板只读聚合（IG-API-016 / IG-API-033）。学生 403 由
 * 调用方在打开前按角色过滤，本组件假定教师/管理员使用。
 */
const fetchFeed = async () => {
  loading.value = true;
  try {
    const res = await getIntegrityFeed(props.examId);
    items.value = Array.isArray(res.data) ? res.data : [];
  } catch (e) {
    if (e && e.response && e.response.status === 403) {
      message.error('无权查看诚信看板');
      emit('close');
      return;
    }
    // 失败不弹错，避免打断监考；下一次轮询自动重试。
  } finally {
    loading.value = false;
  }
};

/**
 * 触发教师强制结束某生考试（IG-5 / IG-APP-074）。走后端
 * /proctor-force-submit，服务端在同一 submission 记录上写
 * PROCTOR_FORCE_SUBMIT 日志（IG-LOG-021）并把 IN_PROGRESS 翻成
 * SUBMITTED，复用第一轮交卷记录而非新起一套。
 * @param {Object} row - 诚信看板行
 */
const handleForceSubmit = (row) => {
  Modal.confirm({
    title: '确认强制结束该生考试？',
    content: `学号 ${row.username}（${row.fullName || ''}）将被立即交卷，当前已答内容按服务端记录结算。`,
    okText: '强制结束',
    cancelText: '取消',
    okType: 'danger',
    onOk: async () => {
      forcingId.value = row.studentId;
      try {
        await proctorForceSubmit(props.examId, row.studentId);
        message.success(`已强制结束 ${row.username} 的考试`);
        emit('forced', row);
        await fetchFeed();
      } catch (e) {
        message.error('操作失败，请稍后重试');
      } finally {
        forcingId.value = null;
      }
    },
  });
};

/**
 * 导出 integrity-{examId}.csv（UTF-8 BOM，IG-EXPORT-005）。
 */
const handleExport = async () => {
  try {
    const res = await exportIntegrityCsv(props.examId);
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `integrity-${props.examId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    message.error('导出失败，请稍后重试');
  }
};

/**
 * Round 4 (SM-1 ~ SM-5): 教师确认结算。二次确认文案含「确认结算后不可恢复」；
 * 成功提示固定为「本场考试已结算」；失败提示使用中文，无英文。
 * 后端只置 Exam.settled=true 并返回整数摘要，不改动任何学生得分或批改结果。
 */
const handleSettle = () => {
  Modal.confirm({
    title: '确认结算本场考试？',
    content: '确认结算后不可恢复，本场考试将标记为已结算，学生得分与教师批改保持不变。',
    okText: '确认结算',
    cancelText: '取消',
    okType: 'danger',
    onOk: async () => {
      settling.value = true;
      try {
        await settleExamSession(props.examId);
        settled.value = true;
        message.success('本场考试已结算');
        emit('settled');
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      } catch (e) {
        message.error('结算失败，请稍后重试');
      } finally {
        settling.value = false;
      }
    },
  });
};

const columns = computed(() => [
  { title: '学号', dataIndex: 'username', key: 'username', width: 110 },
  { title: '姓名', dataIndex: 'fullName', key: 'fullName', width: 110 },
  { title: '切屏次数', dataIndex: 'tabSwitchCount', key: 'tabSwitchCount', width: 90, align: 'center' },
  { title: '心跳失败次数', dataIndex: 'heartbeatFailCount', key: 'heartbeatFailCount', width: 110, align: 'center' },
  { title: '风险分', dataIndex: 'riskScore', key: 'riskScore', width: 90, align: 'center' },
  {
    title: '状态',
    key: 'statusLabel',
    width: 90,
    align: 'center',
    customRender: ({ record }) => h(Tag, { color: statusColor(record.statusLabel) }, () => record.statusLabel),
  },
  {
    title: '操作',
    key: 'action',
    width: 130,
    align: 'center',
    customRender: ({ record }) =>
      h(Button, {
        size: 'small',
        danger: true,
        loading: forcingId.value === record.studentId,
        onClick: () => handleForceSubmit(record),
      }, () => '强制结束该生'),
  },
]);

onMounted(() => {
  fetchFeed();
  const intervalMs = Math.max(1, props.pollSec | 0) * 1000;
  pollTimer = setInterval(fetchFeed, intervalMs);
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <div class="integrity-board">
    <div class="ib-toolbar">
      <span class="ib-title">诚信看板</span>
      <Space>
        <Button size="small" @click="fetchFeed" :loading="loading">刷新</Button>
        <Button size="small" @click="handleExport">导出 CSV</Button>
        <Button
          size="small"
          type="primary"
          :loading="settling"
          :disabled="settled"
          @click="handleSettle"
        >{{ settled ? '已结算' : '确认结算' }}</Button>
      </Space>
    </div>

    <div v-if="settled" class="ib-settled-banner">本场考试已结算</div>

    <!-- IG-UX-018: 无告警时展示「当前无风险考生」，不留空表 -->
    <div v-if="!loading && items.length === 0" class="ib-empty">
      当前无风险考生
    </div>

    <Table
      v-else
      size="small"
      :columns="columns"
      :data-source="items"
      :loading="loading"
      :pagination="false"
      row-key="studentId"
    />
  </div>
</template>

<style scoped>
.integrity-board { min-width: 720px; }
.ib-toolbar {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 12px;
}
.ib-title { font-weight: 600; font-size: 15px; }
.ib-empty {
  padding: 36px 0; text-align: center; color: #8c8c8c;
  background: #fafafa; border-radius: 6px;
}
.ib-settled-banner {
  margin-bottom: 12px;
  padding: 8px 12px;
  background: #f6ffed;
  border: 1px solid #b7eb8f;
  color: #389e0d;
  border-radius: 6px;
  font-size: 13px;
  text-align: center;
}
</style>
