<template>
  <section>
    <div class="page-title">
      <div>
        <h1>数据同步</h1>
        <p>启动自动同步、每日定时任务、失败重试和增量补齐状态</p>
      </div>
      <a-button type="primary" :loading="triggering || status?.running" @click="trigger">
        {{ status?.running ? '同步进行中' : '立即同步' }}
      </a-button>
    </div>

    <a-alert v-if="error" class="data-alert" type="error" show-icon :message="error" />
    <a-alert
      v-if="status?.lastError"
      class="data-alert"
      type="warning"
      show-icon
      :message="status.lastError"
      description="失败股票会保留待补齐状态，下次同步自动重试。"
    />

    <a-spin :spinning="loading && !status">
      <a-row :gutter="[14, 14]">
        <a-col :xs="24" :xl="16">
          <a-card class="panel" title="同步状态" :bordered="false">
            <div class="sync-header">
              <div>
                <a-tag :color="statusColor">{{ phaseLabel(status?.phase || 'idle') }}</a-tag>
                <span class="muted">触发方式：{{ triggerLabel(status?.trigger) }}</span>
              </div>
              <span class="muted">更新时间：{{ formatTime(status?.finishedAt || status?.startedAt) }}</span>
            </div>

            <a-progress
              v-if="status?.running"
              class="sync-bar"
              :percent="progressPercent"
              :status="status.progress.failed > 0 ? 'exception' : 'active'"
            />
            <div v-if="status?.running" class="sync-counts">
              <span>已处理 {{ status.progress.completed }}</span>
              <span>成功 {{ status.progress.success }}</span>
              <span>失败 {{ status.progress.failed }}</span>
              <span>总计 {{ status.progress.total || '计算中' }}</span>
            </div>

            <a-descriptions :column="{ xs: 1, sm: 2, lg: 3 }" size="small" bordered>
              <a-descriptions-item label="最近交易日">{{ status?.latestTradeDate || status?.database.bars.latestDate || '-' }}</a-descriptions-item>
              <a-descriptions-item label="股票数量">{{ status?.database.active || 0 }}</a-descriptions-item>
              <a-descriptions-item label="日线记录">{{ status?.database.bars.count || 0 }}</a-descriptions-item>
              <a-descriptions-item label="覆盖交易日">{{ status?.database.bars.tradingDays || 0 }}</a-descriptions-item>
              <a-descriptions-item label="待补齐股票">{{ status?.database.pendingBackfills || 0 }}</a-descriptions-item>
              <a-descriptions-item label="数据源">{{ hostLabel(status?.sourceHost) }}</a-descriptions-item>
            </a-descriptions>
          </a-card>
        </a-col>

        <a-col :xs="24" :xl="8">
          <a-card class="panel" title="同步策略" :bordered="false">
            <ul class="strategy-list">
              <li><strong>启动即同步</strong><span>HTTP 服务先启动，行情任务在后台执行。</span></li>
              <li><strong>每日定时</strong><span>交易日 16:35 自动抓取，写入 SQLite。</span></li>
              <li><strong>幂等写入</strong><span>股票代码 + 交易日唯一，重复同步只更新不重复。</span></li>
              <li><strong>增量补齐</strong><span>只拉取本地最后日期之后的数据，失败任务下次继续。</span></li>
              <li><strong>快速查询</strong><span>WAL、日期索引、服务端分页避免全表扫描。</span></li>
            </ul>
          </a-card>
        </a-col>
      </a-row>

      <a-card class="panel recent-card" title="最近同步记录" :bordered="false">
        <a-table
          row-key="id"
          size="small"
          :columns="columns"
          :data-source="status?.recentRuns || []"
          :pagination="false"
          :scroll="{ x: 900 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'status'">
              <a-tag :color="runStatusColor(record.status)">{{ runStatusLabel(record.status) }}</a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'trigger'">
              {{ triggerLabel(record.trigger) }}
            </template>
            <template v-else-if="column.dataIndex === 'startedAt'">
              {{ formatTime(record.startedAt) }}
            </template>
            <template v-else-if="column.dataIndex === 'finishedAt'">
              {{ formatTime(record.finishedAt) }}
            </template>
          </template>
          <template #emptyText>
            <a-empty description="暂无同步记录" />
          </template>
        </a-table>
      </a-card>
    </a-spin>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { TableColumnsType } from 'ant-design-vue';
import { api } from '@/api/client';
import type { RecentSyncRun, SyncStatus } from '@/api/types';
import { formatTime, phaseLabel } from '@/utils/format';

const loading = ref(false);
const triggering = ref(false);
const error = ref('');
const status = ref<SyncStatus | null>(null);
let timer: number | undefined;

const columns: TableColumnsType<RecentSyncRun> = [
  { title: '状态', dataIndex: 'status', width: 90 },
  { title: '触发', dataIndex: 'trigger', width: 90 },
  { title: '开始时间', dataIndex: 'startedAt', width: 180 },
  { title: '完成时间', dataIndex: 'finishedAt', width: 180 },
  { title: '交易日', dataIndex: 'latestTradeDate', width: 115 },
  { title: '股票数', dataIndex: 'stockCount', align: 'right', width: 90 },
  { title: '快照数', dataIndex: 'barCount', align: 'right', width: 90 },
  { title: '说明', dataIndex: 'message' },
];

const progressPercent = computed(() => {
  if (!status.value?.progress.total) return 0;
  return Math.min(100, Math.round((status.value.progress.completed / status.value.progress.total) * 100));
});

const statusColor = computed(() => {
  if (status.value?.running) return 'processing';
  if (status.value?.lastError) return 'warning';
  if (status.value?.phase === 'success') return 'success';
  return 'default';
});

function triggerLabel(value?: string | null) {
  return ({ startup: '启动', schedule: '定时', manual: '手动' } as Record<string, string>)[value || ''] || value || '-';
}

function hostLabel(value?: string | null) {
  return value ? value.replace(/^https?:\/\//, '') : '-';
}

function runStatusLabel(value: string) {
  return ({ running: '运行中', success: '成功', partial: '部分成功', failed: '失败' } as Record<string, string>)[value] || value;
}

function runStatusColor(value: string) {
  return ({ running: 'processing', success: 'success', partial: 'warning', failed: 'error' } as Record<string, string>)[value] || 'default';
}

async function load() {
  loading.value = true;
  try {
    status.value = await api.getSyncStatus();
    error.value = '';
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '同步状态加载失败';
  } finally {
    loading.value = false;
  }
}

async function trigger() {
  triggering.value = true;
  error.value = '';
  try {
    const result = await api.triggerSync();
    status.value = result.status;
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '同步任务启动失败';
  } finally {
    triggering.value = false;
  }
}

onMounted(() => {
  load();
  timer = window.setInterval(load, 5000);
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<style scoped>
.sync-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.sync-header > div {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sync-bar {
  margin-bottom: 8px;
}

.sync-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  color: #64748b;
  font-size: 12px;
  margin-bottom: 16px;
}

.strategy-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.strategy-list li {
  display: flex;
  flex-direction: column;
  padding: 10px 0;
  border-bottom: 1px dashed #e2e8f0;
}

.strategy-list li:last-child {
  border-bottom: 0;
}

.strategy-list strong {
  font-size: 13px;
}

.strategy-list span {
  margin-top: 3px;
  color: #64748b;
  font-size: 12px;
  line-height: 1.5;
}

.recent-card {
  margin-top: 14px;
}

@media (max-width: 720px) {
  .sync-header {
    flex-direction: column;
  }
}
</style>
