<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useConfigStore } from '@/stores/config';
import { message } from 'ant-design-vue';
import {
  LeftOutlined, RightOutlined, FlagOutlined, FlagFilled,
  AppstoreOutlined, UserOutlined, EyeOutlined,
  InfoCircleOutlined, SafetyOutlined, CheckCircleFilled, CloseCircleFilled,
  WifiOutlined
} from '@ant-design/icons-vue';
import { useExamProgress } from '@/composables/useExamProgress';
import { useExamData } from '@/composables/useExamData';
import { useExamTimer } from '@/composables/useExamTimer';
import { useExamAntiCheat } from '@/composables/useExamAntiCheat';
import { useExamSubmission } from '@/composables/useExamSubmission';
import { useExamAnalysis } from '@/composables/useExamAnalysis';
import { useExamHeartbeat } from '@/composables/useExamHeartbeat';
import { getSystemConfig } from '@/api';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const configStore = useConfigStore();
const examId = route.params.id;
const submissionId = route.query.submissionId;
const isAnalysis = computed(() => !!submissionId);

const { answers, flagged, restoreFromStorage, clearStorage, toggleFlag: toggleFlagBase } =
  useExamProgress(examId, authStore.user?.id, computed(() => !isAnalysis.value));

const {
  exam, questions, submissionData, loading, currentIndex,
  currentQuestion, totalScore, fetchData,
  jumpTo, nextQuestion, prevQuestion,
} = useExamData(
  examId,
  submissionId,
  answers,
  (msg) => { message.error(msg); router.push('/dashboard'); }
);

const {
  timeLeft, startTimer, stopTimer, formatTime,
} = useExamTimer(() => submission.handleSubmit(true));

const {
  tabSwitchCount, videoRef, activate: activateAntiCheat, deactivate: deactivateAntiCheat,
} = useExamAntiCheat(
  examId, exam, isAnalysis, timeLeft,
  (auto) => submission.handleSubmit(auto)
);

const submission = useExamSubmission(
  examId,
  answers,
  () => { stopTimer(); deactivateAntiCheat(); heartbeat.stop(); },
  clearStorage,
  () => router.push({ path: '/dashboard', query: { tab: 'scores' } })
);

const {
  getCorrectAnswer, getAnalysis, getTeacherComment, getQuestionScore, isCorrect,
} = useExamAnalysis(exam, questions, submissionData, isAnalysis, answers);

// Heartbeat interval from system config (CFG-008 / SEED-007): default 15s, fallback on missing/invalid.
const heartbeatIntervalSec = ref(15);

const heartbeat = useExamHeartbeat(
  examId,
  answers,
  computed(() => questions.value.length),
  tabSwitchCount,
  heartbeatIntervalSec,
  (auto) => submission.handleSubmit(auto)
);

const heartbeatStatusText = computed(() => {
  if (isAnalysis.value) return '';
  if (heartbeat.connectionStatus.value === 'connected') return '已连接';
  if (heartbeat.connectionStatus.value === 'retrying') return '重试中';
  return '已断线';
});

const heartbeatStatusColor = computed(() => {
  if (heartbeat.connectionStatus.value === 'connected') return '#52c41a';
  if (heartbeat.connectionStatus.value === 'retrying') return '#faad14';
  return '#ff4d4f';
});

const toggleFlag = () => {
  if (currentQuestion.value) {
    toggleFlagBase(currentQuestion.value.question.id);
  }
};

onMounted(async () => {
  await fetchData();

  if (!isAnalysis.value && exam.value) {
    restoreFromStorage();
    startTimer(exam.value.duration * 60);
    activateAntiCheat();

    // Load heartbeat interval from system config; fall back to 15 on any error (CFG-008).
    try {
      const cfgRes = await getSystemConfig();
      const val = cfgRes.data?.heartbeatIntervalSec;
      if (val && Number.isInteger(val) && val > 0) {
        heartbeatIntervalSec.value = val;
      }
    } catch (_) { /* keep default 15 */ }

    heartbeat.start();
  }
});
</script>

<template>
  <div class="exam-page-container" v-if="exam">
    <a-layout class="full-height-layout">
      <!-- Fixed Sticky Header -->
      <a-layout-header class="prof-exam-header">
         <div class="header-left">
           <div class="brand-logo" v-if="configStore.logoUrl">
             <img :src="configStore.logoUrl" alt="logo" />
           </div>
           <div class="exam-meta-info">
             <h2 class="exam-title-text">{{ exam.title }}</h2>
             <span class="course-tag">{{ exam.course }}</span>
           </div>
         </div>
         
         <div class="header-center">
            <div class="timer-display" :class="{ 'urgent': timeLeft < (exam.duration * 60 * 0.1) }" v-if="!isAnalysis">
               <span class="time-label">剩余时间</span>
               <span class="time-val">{{ formatTime(timeLeft) }}</span>
               <div class="progress-under">
                 <div class="progress-bar" :style="{ width: (timeLeft / (exam.duration * 60) * 100) + '%' }"></div>
               </div>
            </div>
            <div v-else class="analysis-badge">
               <EyeOutlined /> 试卷解析预览模式
            </div>
         </div>
         
         <div class="header-right">
            <div class="user-id-badge">
               <UserOutlined /> {{ authStore.user?.fullName }} ({{ authStore.user?.username }})
            </div>
            <a-button type="primary" danger shape="round" @click="handleSubmit(false)" v-if="!isAnalysis" class="finish-exam-btn">
               提交试卷
            </a-button>
            <a-button shape="round" @click="router.push('/dashboard')" v-else>
               退出解析
            </a-button>
         </div>
      </a-layout-header>
      
      <a-layout class="exam-main-layout">
         <!-- Left Sider: Answer Sheet & Monitor -->
         <a-layout-sider width="320" theme="light" class="prof-exam-sider" :trigger="null">
            <div class="sider-inner">
               <div class="navigator-card">
                  <div class="nav-header">
                     <AppstoreOutlined /> 答题卡导航
                  </div>
                  <div class="nav-indicators">
                     <div class="ind-item"><span class="dot current"></span> 当前</div>
                     <div class="ind-item"><span class="dot done"></span> 已答</div>
                     <div class="ind-item"><span class="dot flag"></span> 标记</div>
                     <div class="ind-item"><span class="dot"></span> 未答</div>
                  </div>
                  <div class="nav-grid">
                     <div 
                        v-for="(q, idx) in questions" 
                        :key="q.id" 
                        class="nav-cell"
                        :class="{ 
                           'is-active': currentIndex === idx,
                           'is-done': answers[q.question.id] !== undefined && answers[q.question.id] !== '',
                           'is-flagged': flagged.has(q.question.id)
                        }"
                        @click="jumpTo(idx)"
                     >
                        {{ idx + 1 }}
                     </div>
                  </div>
               </div>
               
               <div v-if="!isAnalysis && exam.enableCamera" class="monitor-card">
                  <div class="monitor-head">智能监考系统</div>
                  <div class="video-container">
                    <video ref="videoRef" autoplay playsinline muted></video>
                    <div class="live-status">
                       <span class="status-pulse"></span> REC 实时监控中
                    </div>
                  </div>
               </div>

               <div class="exam-rules-mini">
                  <p><InfoCircleOutlined /> 系统检测到切屏将立即计入次数</p>
                  <p v-if="!exam.allowTabSwitch"><SafetyOutlined /> 切屏限制: {{ tabSwitchCount }} / {{ exam.tabSwitchLimit }}</p>
                  <p v-if="!isAnalysis" class="hb-status-line">
                    <WifiOutlined :style="{ color: heartbeatStatusColor }" />
                    <span>网络状态：{{ heartbeatStatusText }}</span>
                  </p>
                  <p v-if="!isAnalysis && heartbeat.graceSecondsRemaining > 0" class="hb-grace">
                    {{ heartbeat.graceDisplay }}
                  </p>
               </div>
            </div>
         </a-layout-sider>

         <!-- Right Content: Question Content -->
         <a-layout-content class="prof-exam-content">
            <div class="question-canvas" v-if="currentQuestion">
               <div class="q-scope-header">
                  <div class="q-type-label">
                     <a-tag color="blue">
                        {{ { 'SINGLE': '单选题', 'MULTI': '多选题', 'JUDGE': '判断题', 'SHORT': '简答题' }[currentQuestion.question.type] }}
                     </a-tag>
                     <span class="q-index-info">第 {{ currentIndex + 1 }} 题 / 共 {{ questions.length }} 题</span>
                  </div>
                  <div class="q-actions-right">
                    <span class="q-score-tag">分值: {{ currentQuestion.score }}分</span>
                    <a-button 
                      v-if="!isAnalysis"
                      type="text" 
                      class="flag-btn" 
                      @click="toggleFlag"
                      :class="{ 'flagged-active': flagged.has(currentQuestion.question.id) }"
                    >
                      <template #icon>
                        <FlagFilled v-if="flagged.has(currentQuestion.question.id)" />
                        <FlagOutlined v-else />
                      </template>
                      标记此题
                    </a-button>
                  </div>
               </div>

               <div class="q-content-body">
                  <div class="question-text" v-html="currentQuestion.question.content"></div>
                  
                  <div class="answer-interaction-area">
                     <!-- SINGLE -->
                     <a-radio-group v-if="currentQuestion.question.type === 'SINGLE'" v-model:value="answers[currentQuestion.question.id]" :disabled="isAnalysis" class="choice-group">
                        <a-radio class="choice-item" v-for="opt in JSON.parse(currentQuestion.question.options)" :key="opt.label" :value="opt.label">
                           <span class="choice-key">{{ opt.label }}</span>
                           <span class="choice-text">{{ opt.text }}</span>
                        </a-radio>
                     </a-radio-group>
                     
                     <!-- MULTI -->
                     <a-checkbox-group v-if="currentQuestion.question.type === 'MULTI'" v-model:value="answers[currentQuestion.question.id]" :disabled="isAnalysis" class="choice-group">
                        <div v-for="opt in JSON.parse(currentQuestion.question.options)" :key="opt.label" class="choice-item multi-wrap">
                           <a-checkbox :value="opt.label">
                              <span class="choice-key">{{ opt.label }}</span>
                              <span class="choice-text">{{ opt.text }}</span>
                           </a-checkbox>
                        </div>
                     </a-checkbox-group>

                     <!-- JUDGE -->
                     <a-radio-group v-if="currentQuestion.question.type === 'JUDGE'" v-model:value="answers[currentQuestion.question.id]" :disabled="isAnalysis" class="judge-group">
                        <a-radio-button value="TRUE" class="judge-btn">正确 (TRUE)</a-radio-button>
                        <a-radio-button value="FALSE" class="judge-btn">错误 (FALSE)</a-radio-button>
                     </a-radio-group>
                     
                     <!-- SHORT -->
                     <a-textarea 
                        v-if="currentQuestion.question.type === 'SHORT'" 
                        v-model:value="answers[currentQuestion.question.id]" 
                        placeholder="在此输入您的回答..."
                        :rows="12" 
                        :disabled="isAnalysis" 
                        class="essay-editor"
                     />
                  </div>
               </div>

               <!-- Analysis View (Visible only during review) -->
               <div v-if="isAnalysis" class="prof-analysis-section">
                  <div class="analysis-header-row">
                     <div class="judge-banner" :class="isCorrect(currentQuestion.question.id) ? 'correct' : 'wrong'">
                        <CheckCircleFilled v-if="isCorrect(currentQuestion.question.id)" />
                        <CloseCircleFilled v-else />
                        <span>{{ isCorrect(currentQuestion.question.id) ? '回答正确' : '回答错误' }}</span>
                     </div>
                     <div class="analysis-stat-info">
                        本题得分: <span class="score-num">{{ getQuestionScore(currentQuestion.question.id) }}</span> / {{ currentQuestion.score }}
                     </div>
                  </div>
                  
                  <div class="analysis-details-grid">
                     <div class="detail-col">
                        <div class="detail-label">我的作答</div>
                        <div class="detail-val" :class="{ 'error-text': !isCorrect(currentQuestion.question.id) }">
                           {{ answers[currentQuestion.question.id] || '(未答)' }}
                        </div>
                     </div>
                     <div class="detail-col">
                        <div class="detail-label">正确答案</div>
                        <div class="detail-val correct-text">{{ getCorrectAnswer(currentQuestion.question.id) }}</div>
                     </div>
                  </div>

                  <div class="teacher-comment-box" v-if="getTeacherComment(currentQuestion.question.id)">
                     <div class="comment-label">教师评语</div>
                     <div class="comment-content">{{ getTeacherComment(currentQuestion.question.id) }}</div>
                  </div>

                  <div class="explanation-box">
                     <div class="exp-label">解析说明</div>
                     <div class="exp-content">{{ getAnalysis(currentQuestion.question.id) || '暂无解析数据' }}</div>
                  </div>
               </div>
            </div>

            <!-- Enhanced Sticky Pager -->
            <div class="prof-exam-pager">
               <div class="pager-left">
                  <a-button @click="prevQuestion" :disabled="currentIndex === 0" size="large" ghost type="primary" class="nav-btn">
                     <LeftOutlined /> 上一题
                  </a-button>
               </div>
               <div class="pager-center">
                  进度: <a-progress :percent="Math.round(((Object.keys(answers).filter(k => answers[k] !== '').length) / questions.length) * 100)" size="small" style="width: 200px" />
               </div>
               <div class="pager-right">
                  <a-button type="primary" @click="nextQuestion" :disabled="currentIndex === questions.length - 1" size="large" class="nav-btn next">
                     下一题 <RightOutlined />
                  </a-button>
               </div>
            </div>
         </a-layout-content>
      </a-layout>
    </a-layout>
  </div>
  <div v-else class="prof-exam-loading">
    <a-spin size="large" tip="系统正在加载试卷，请稍候..." />
  </div>
</template>

<style scoped>
.exam-page-container {
  height: 100vh;
  background-color: #f7f9fc;
}
.full-height-layout {
  height: 100%;
}

/* Header Styles */
.prof-exam-header {
  height: 72px;
  background: white;
  border-bottom: 2px solid #e1e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 32px;
  line-height: normal;
  z-index: 1000;
  box-shadow: 0 2px 8px rgba(0,0,0,0.05);
}
.header-left {
  display: flex;
  align-items: center;
  gap: 20px;
}
.brand-logo img {
  height: 36px;
}
.exam-title-text {
  font-size: 18px;
  font-weight: 600;
  margin: 0;
  color: #1a1a1a;
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.course-tag {
  font-size: 12px;
  color: #8c8c8c;
  background: #f0f2f5;
  padding: 2px 8px;
  border-radius: 4px;
}

.header-center {
  flex: 1;
  display: flex;
  justify-content: center;
}
.timer-display {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 240px;
}
.time-label {
  font-size: 11px;
  color: #999;
  text-transform: uppercase;
  margin-bottom: 2px;
}
.time-val {
  font-size: 24px;
  font-weight: 700;
  color: #1890ff;
  font-family: 'JetBrains Mono', 'Monaco', monospace;
  line-height: 1;
}
.timer-display.urgent .time-val {
  color: #f5222d;
  animation: timer-pulse 1s infinite;
}
.progress-under {
  width: 100%;
  height: 4px;
  background: #e1e8f0;
  border-radius: 2px;
  margin-top: 6px;
  overflow: hidden;
}
.progress-bar {
  height: 100%;
  background: #1890ff;
  transition: width 0.3s;
}
.timer-display.urgent .progress-bar {
  background: #f5222d;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 24px;
}
.user-id-badge {
  color: #595959;
  font-size: 14px;
}
.finish-exam-btn {
  font-weight: 600;
  padding: 0 28px;
  height: 40px;
}

/* Sider Styles */
.prof-exam-sider {
  border-right: 1px solid #e1e8f0;
  overflow-y: auto;
}
.sider-inner {
  padding: 24px;
}
.navigator-card {
  background: white;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}
.nav-header {
  font-weight: 600;
  font-size: 16px;
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: #262626;
}
.nav-indicators {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 24px;
  padding: 12px;
  background: #f8fafc;
  border-radius: 8px;
}
.ind-item {
  font-size: 12px;
  color: #8c8c8c;
  display: flex;
  align-items: center;
  gap: 6px;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1px solid #d9d9d9;
}
.dot.current { background: #1890ff; border-color: #1890ff; }
.dot.done { background: #e6f7ff; border-color: #91d5ff; }
.dot.flag { background: #faad14; border-color: #faad14; }

.nav-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}
.nav-cell {
  width: 100%;
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #e1e8f0;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
  transition: all 0.2s;
  font-size: 14px;
}
.nav-cell:hover {
  border-color: #1890ff;
  color: #1890ff;
}
.nav-cell.is-done {
  background: #e6f7ff;
  border-color: #91d5ff;
}
.nav-cell.is-flagged {
  background: #fffbe6;
  border-color: #faad14;
  position: relative;
}
.nav-cell.is-active {
  background: #1890ff !important;
  border-color: #1890ff !important;
  color: white !important;
  box-shadow: 0 4px 8px rgba(24, 144, 255, 0.35);
}

.monitor-card {
  margin-top: 24px;
  background: #000;
  border-radius: 12px;
  overflow: hidden;
  position: relative;
}
.monitor-head {
  padding: 8px 12px;
  font-size: 10px;
  color: rgba(255,255,255,0.7);
  background: rgba(40,40,40,0.8);
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1;
}
.video-container {
  width: 100%;
  aspect-ratio: 16/10;
}
.video-container video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.live-status {
  position: absolute;
  bottom: 8px;
  right: 8px;
  font-size: 9px;
  color: #52c41a;
  background: rgba(0,0,0,0.6);
  padding: 2px 8px;
  border-radius: 10px;
}
.status-pulse {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: #52c41a;
  border-radius: 50%;
  margin-right: 4px;
  animation: status-pulse 1.5s infinite;
}

.exam-rules-mini {
  margin-top: 24px;
  padding: 16px;
  background: #fff1f0;
  border-radius: 8px;
  font-size: 12px;
  color: #cf1322;
}
.exam-rules-mini p {
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.exam-rules-mini .hb-grace {
  color: #d46b08;
  font-weight: 600;
}

/* Content Area Styles */
.prof-exam-content {
  padding: 40px 60px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.question-canvas {
  background: white;
  min-height: 600px;
  border-radius: 16px;
  padding: 48px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.04);
  margin-bottom: 40px;
  flex: 1;
}

.q-scope-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 32px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f0f2f5;
}
.q-index-info {
  margin-left: 12px;
  font-size: 14px;
  color: #8c8c8c;
}
.q-score-tag {
  color: #595959;
  font-size: 14px;
  margin-right: 20px;
}
.flag-btn {
  color: #8c8c8c;
}
.flagged-active {
  color: #faad14 !important;
}

.question-text {
  font-size: 20px;
  line-height: 1.8;
  color: #1a1a1a;
  margin-bottom: 40px;
}

.answer-interaction-area {
  margin-top: 24px;
}
.choice-group {
  width: 100%;
}
.choice-item {
  width: 100%;
  margin-bottom: 16px !important;
  display: flex !important;
  align-items: center;
  padding: 16px 24px;
  border: 1px solid #e1e8f0;
  border-radius: 12px;
  transition: all 0.2s;
  font-size: 16px;
}
.choice-item:hover {
  border-color: #1890ff;
  background: #f0f7ff;
}
.choice-item.ant-radio-wrapper-checked, 
.choice-item.ant-checkbox-wrapper-checked {
  border-color: #1890ff;
  background: #f0f7ff;
}
.choice-key {
  font-weight: 700;
  margin-right: 12px;
  color: #1890ff;
}
.choice-text {
  color: #262626;
}

.judge-group {
  display: flex;
  gap: 16px;
}
.judge-btn {
  height: 50px;
  min-width: 160px;
  text-align: center;
  line-height: 48px;
}

.essay-editor {
  border-radius: 12px;
  padding: 24px;
  font-size: 17px;
  line-height: 1.8;
  background: #f8fafc;
}

/* Sticky Pager */
.prof-exam-pager {
  position: sticky;
  bottom: 0px;
  background: white;
  padding: 20px 40px;
  border-radius: 12px;
  box-shadow: 0 -4px 12px rgba(0,0,0,0.05);
  display: flex;
  justify-content: space-between;
  align-items: center;
  z-index: 99;
}
.nav-btn {
  min-width: 140px;
  height: 46px;
  font-weight: 600;
  border-radius: 23px;
}

/* Analysis Styles */
.prof-analysis-section {
  margin-top: 48px;
  background: #f8fafc;
  padding: 32px;
  border-radius: 16px;
  border-left: 6px solid #1890ff;
}
.analysis-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
.judge-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 18px;
  font-weight: 700;
}
.judge-banner.correct { color: #52c41a; }
.judge-banner.wrong { color: #f5222d; }

.score-num {
  font-size: 24px;
  color: #1890ff;
  font-weight: 800;
}
.analysis-details-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  margin-bottom: 32px;
}
.detail-label {
  font-size: 13px;
  color: #8c8c8c;
  margin-bottom: 8px;
}
.detail-val {
  font-size: 18px;
  font-weight: 600;
  padding: 12px 16px;
  background: white;
  border-radius: 8px;
  border: 1px dashed #d9d9d9;
}
.correct-text { color: #52c41a; border-color: #b7eb8f; background: #f6ffed; }
.error-text { color: #f5222d; border-color: #ffa39e; background: #fff1f0; }

.teacher-comment-box, .explanation-box {
  margin-bottom: 24px;
}
.comment-label, .exp-label {
  font-weight: 600;
  color: #262626;
  margin-bottom: 10px;
}
.comment-content {
  background: #e6f7ff;
  padding: 16px;
  border-radius: 8px;
  border: 1px solid #91d5ff;
  color: #0050b3;
}
.exp-content {
  line-height: 1.8;
  color: #595959;
}

.prof-exam-loading {
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: white;
}

@keyframes timer-pulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.05); }
  100% { transform: scale(1); }
}
@keyframes status-pulse {
  0% { opacity: 1; }
  50% { opacity: 0.4; }
  100% { opacity: 1; }
}

/* Custom Checkbox/Radio overrides for premium feel */
:deep(.ant-radio-wrapper::after), :deep(.ant-checkbox-wrapper::after) {
  display: none !important;
}
:deep(.ant-radio-inner), :deep(.ant-checkbox-inner) {
  width: 20px;
  height: 20px;
}
:deep(.choice-text) {
  white-space: normal;
}
</style>
