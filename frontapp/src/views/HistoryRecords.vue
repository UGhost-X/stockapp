<template>
  <section>
    <div class="page-title">
      <div>
        <h1>个股历史</h1>
        <p>查询本地 SQLite 中已保存的沪深主板日线数据</p>
      </div>
      <a-input-search
        v-model:value="inputCode"
        style="width: 240px"
        placeholder="输入 6 位股票代码"
        enter-button="查询"
        :loading="loading"
        @search="load"
        @change="handleInput"
      />
    </div>

    <a-alert v-if="error" class="data-alert" type="error" show-icon :message="error" />

    <a-card v-if="bars.stock" class="panel stock-summary" :bordered="false">
      <div class="stock-heading">
        <div>
          <h2>{{ bars.stock.name }}</h2>
          <span>{{ bars.stock.code }} · {{ bars.stock.exchange }}</span>
        </div>
        <a-space wrap>
          <a-tag color="blue">{{ bars.stock.exchange === 'SH' ? '上海主板' : '深圳主板' }}</a-tag>
          <a-tag>日线 {{ bars.stock.barCount }} 条</a-tag>
          <a-tag>{{ bars.stock.firstTradeDate || '-' }} 至 {{ bars.stock.lastTradeDate || '-' }}</a-tag>
        </a-space>
      </div>
    </a-card>

    <a-card class="panel history-card" :bordered="false">
      <a-table
        row-key="tradeDate"
        size="middle"
        :columns="columns"
        :data-source="bars.items"
        :loading="loading"
        :pagination="pagination"
        :scroll="{ x: 1050 }"
        class="compact-table"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'tradeDate'">
            <strong class="mono">{{ record.tradeDate }}</strong>
          </template>
          <template v-else-if="column.dataIndex === 'close'">
            <span class="mono">{{ price(record.close) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'pctChange'">
            <span class="mono" :class="changeClass(record.pctChange)">{{ pct(record.pctChange) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'changeAmount'">
            <span class="mono" :class="changeClass(record.changeAmount)">{{ price(record.changeAmount) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'volume'">
            <span class="mono">{{ compactNumber(record.volume) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'amount'">
            <span class="mono">{{ compactNumber(record.amount) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'turnover'">
            <span class="mono">{{ record.turnover == null ? '-' : `${record.turnover.toFixed(2)}%` }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'amplitude'">
            <span class="mono">{{ record.amplitude == null ? '-' : `${record.amplitude.toFixed(2)}%` }}</span>
          </template>
        </template>
        <template #emptyText>
          <a-empty description="暂无该股票历史数据，请等待增量补齐" />
        </template>
      </a-table>
    </a-card>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { TableColumnsType } from 'ant-design-vue';
import { api } from '@/api/client';
import type { BarRow, BarsResponse, StockInfo } from '@/api/types';
import { changeClass, compactNumber, pct, price } from '@/utils/format';

const route = useRoute();
const inputCode = ref(String(route.query.code || '600000'));
const loading = ref(false);
const error = ref('');
const bars = reactive<{ stock: StockInfo | null; items: BarRow[] }>({
  stock: null,
  items: [],
});
const page = ref(1);
const pageSize = ref(50);

const columns: TableColumnsType<BarRow> = [
  { title: '交易日', dataIndex: 'tradeDate', fixed: 'left', width: 115 },
  { title: '开盘', dataIndex: 'open', align: 'right', width: 85 },
  { title: '收盘', dataIndex: 'close', align: 'right', width: 85 },
  { title: '最高', dataIndex: 'high', align: 'right', width: 85 },
  { title: '最低', dataIndex: 'low', align: 'right', width: 85 },
  { title: '涨跌幅', dataIndex: 'pctChange', align: 'right', width: 90 },
  { title: '涨跌额', dataIndex: 'changeAmount', align: 'right', width: 90 },
  { title: '成交量', dataIndex: 'volume', align: 'right', width: 105 },
  { title: '成交额', dataIndex: 'amount', align: 'right', width: 110 },
  { title: '换手率', dataIndex: 'turnover', align: 'right', width: 85 },
  { title: '振幅', dataIndex: 'amplitude', align: 'right', width: 85 },
];

const pagination = computed(() => ({
  current: page.value,
  pageSize: pageSize.value,
  total: bars.items.length,
  showSizeChanger: true,
  pageSizeOptions: ['20', '50', '100', '200'],
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (nextPage: number, nextPageSize: number) => {
    page.value = nextPage;
    pageSize.value = nextPageSize;
  },
}));

async function load() {
  const code = inputCode.value.trim();
  if (!/^\d{6}$/.test(code)) {
    error.value = '请输入 6 位股票代码';
    return;
  }

  loading.value = true;
  error.value = '';
  page.value = 1;
  try {
    const result: BarsResponse = await api.getBars(code, { limit: 500 });
    bars.stock = result.stock;
    bars.items = result.items;
  } catch (requestError) {
    bars.stock = null;
    bars.items = [];
    error.value = requestError instanceof Error ? requestError.message : '历史行情加载失败';
  } finally {
    loading.value = false;
  }
}

function handleInput() {
  error.value = '';
}

onMounted(load);
</script>

<style scoped>
.stock-summary {
  margin-bottom: 14px;
}

.stock-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.stock-heading h2 {
  margin: 0;
  font-size: 22px;
}

.stock-heading span {
  color: #64748b;
  font-size: 13px;
}

.history-card :deep(.ant-table-body) {
  max-height: calc(100vh - 390px);
}

@media (max-width: 720px) {
  .stock-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
