<template>
  <section>
    <div class="page-title">
      <div>
        <h1>市场概览</h1>
        <p>沪深主板本地行情快照与每日增量同步状态</p>
      </div>
      <a-space>
        <a-tag v-if="data?.date" color="blue">{{ data.date }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <a-alert
      v-if="error"
      class="data-alert"
      type="error"
      show-icon
      :message="error"
      description="本地已有数据仍可查询；同步任务会在下一次启动或定时任务中重试。"
    />

    <a-spin :spinning="loading && !data">
      <a-row :gutter="[14, 14]">
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="股票数量" :value="data?.summary.stockCount || 0" />
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="上涨" :value="data?.summary.upCount || 0" :value-style="{ color: '#d92d20' }" />
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="下跌" :value="data?.summary.downCount || 0" :value-style="{ color: '#079455' }" />
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="平盘" :value="data?.summary.flatCount || 0" />
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="成交额" :value="compactNumber(data?.summary.amount)" />
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="panel metric-card">
            <a-statistic title="数据库日线" :value="data?.sync.database.bars.count || 0" />
          </a-card>
        </a-col>
      </a-row>

      <a-alert
        class="data-alert sync-alert"
        :type="syncAlertType"
        show-icon
        :message="syncMessage"
      >
        <template #description>
          <div v-if="data?.sync.running" class="sync-progress">
            <a-progress
              :percent="syncPercent"
              size="small"
              :status="data.sync.progress.failed > 0 ? 'exception' : 'active'"
            />
            <span>
              {{ phaseLabel(data.sync.phase) }}
              · {{ data.sync.progress.completed }}/{{ data.sync.progress.total || '...' }}
              <template v-if="data.sync.progress.failed">· 失败 {{ data.sync.progress.failed }}</template>
            </span>
          </div>
          <span v-else>
            最近交易日 {{ data?.sync.database.bars.latestDate || '-' }}，
            覆盖 {{ data?.sync.database.bars.tradingDays || 0 }} 个交易日，
            待补齐 {{ data?.sync.database.pendingBackfills || 0 }} 只股票。
          </span>
        </template>
      </a-alert>

      <a-row :gutter="[14, 14]">
        <a-col :xs="24" :xl="8" v-for="panel in rankingPanels" :key="panel.key">
          <a-card class="panel" :title="panel.title" :bordered="false">
            <a-table
              row-key="code"
              size="small"
              :columns="rankingColumns"
              :data-source="data?.[panel.key] || []"
              :pagination="false"
              :scroll="{ y: 360 }"
              class="compact-table"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.dataIndex === 'name'">
                  <a class="stock-link" @click="openStock(record.code)">
                    <strong>{{ record.name }}</strong>
                    <small>{{ record.code }}</small>
                  </a>
                </template>
                <template v-else-if="column.dataIndex === 'close'">
                  <span class="mono">{{ price(record.close) }}</span>
                </template>
                <template v-else-if="column.dataIndex === 'pctChange'">
                  <span class="mono" :class="changeClass(record.pctChange)">{{ pct(record.pctChange) }}</span>
                </template>
                <template v-else-if="column.dataIndex === 'amount'">
                  <span class="mono muted">{{ compactNumber(record.amount) }}</span>
                </template>
              </template>
            </a-table>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { TableColumnsType } from 'ant-design-vue';
import { api } from '@/api/client';
import type { OverviewResponse, RankingRow } from '@/api/types';
import { changeClass, compactNumber, pct, phaseLabel, price } from '@/utils/format';

type RankingKey = 'gainers' | 'losers' | 'active';

const router = useRouter();
const loading = ref(false);
const error = ref('');
const data = ref<OverviewResponse | null>(null);
let timer: number | undefined;

const rankingPanels: Array<{ key: RankingKey; title: string }> = [
  { key: 'gainers', title: '涨幅榜' },
  { key: 'losers', title: '跌幅榜' },
  { key: 'active', title: '成交额榜' },
];

const rankingColumns: TableColumnsType<RankingRow> = [
  { title: '股票', dataIndex: 'name', width: 150 },
  { title: '现价', dataIndex: 'close', align: 'right', width: 72 },
  { title: '涨跌幅', dataIndex: 'pctChange', align: 'right', width: 78 },
  { title: '成交额', dataIndex: 'amount', align: 'right', width: 86 },
];

const syncPercent = computed(() => {
  const progress = data.value?.sync.progress;
  if (!progress?.total) return 0;
  return Math.min(100, Math.round((progress.completed / progress.total) * 100));
});

const syncAlertType = computed(() => {
  if (!data.value) return 'info';
  if (data.value.sync.lastError) return 'warning';
  if (data.value.sync.running) return 'info';
  return 'success';
});

const syncMessage = computed(() => {
  if (!data.value) return '正在读取同步状态';
  if (data.value.sync.running) return '行情同步任务正在后台运行';
  if (data.value.sync.lastError) return data.value.sync.lastError;
  return '本地 SQLite 数据可用';
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api.getOverview();
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '行情加载失败';
  } finally {
    loading.value = false;
  }
}

function openStock(code: string) {
  router.push({ path: '/historyrecords', query: { code } });
}

onMounted(() => {
  load();
  timer = window.setInterval(load, 60000);
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<style scoped>
.sync-alert {
  margin-top: 14px;
}

.sync-progress {
  display: flex;
  align-items: center;
  gap: 14px;
}

.sync-progress :deep(.ant-progress) {
  flex: 1;
  margin: 0;
}

.stock-link {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.stock-link strong {
  color: #0f172a;
  font-size: 13px;
}

.stock-link small {
  color: #94a3b8;
  font-size: 11px;
}

.stock-link:hover strong {
  color: #2563eb;
}
</style>
