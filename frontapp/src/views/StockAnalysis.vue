<template>
  <section>
    <div class="page-title">
      <div>
        <h1>行情筛选</h1>
        <p>服务端分页查询，避免浏览器一次加载数千只股票</p>
      </div>
      <a-space>
        <a-tag v-if="data?.date" color="blue">{{ data.date }}</a-tag>
        <a-tag>共 {{ data?.total || 0 }} 只</a-tag>
      </a-space>
    </div>

    <a-alert v-if="error" class="data-alert" type="error" show-icon :message="error" />

    <a-card class="panel" :bordered="false">
      <div class="toolbar">
        <a-input-search
          v-model:value="searchInput"
          class="toolbar-grow"
          placeholder="输入股票代码或名称"
          allow-clear
          :loading="loading"
          @search="applySearch"
          @change="handleSearchChange"
        />
        <a-select v-model:value="sortBy" style="width: 150px" @change="resetAndLoad">
          <a-select-option value="pctChange">涨跌幅</a-select-option>
          <a-select-option value="amount">成交额</a-select-option>
          <a-select-option value="volume">成交量</a-select-option>
          <a-select-option value="turnover">换手率</a-select-option>
          <a-select-option value="marketCap">总市值</a-select-option>
          <a-select-option value="code">股票代码</a-select-option>
        </a-select>
        <a-select v-model:value="order" style="width: 110px" @change="resetAndLoad">
          <a-select-option value="desc">从高到低</a-select-option>
          <a-select-option value="asc">从低到高</a-select-option>
        </a-select>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </div>

      <a-table
        row-key="code"
        size="middle"
        :columns="columns"
        :data-source="data?.items || []"
        :loading="loading"
        :pagination="pagination"
        :scroll="{ x: 1050 }"
        class="compact-table"
        @change="handleTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'name'">
            <a class="stock-link" @click="openStock(record.code)">
              <strong>{{ record.name }}</strong>
              <small>{{ record.code }} · {{ record.exchange }}</small>
            </a>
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
          <template v-else-if="column.dataIndex === 'marketCap'">
            <span class="mono">{{ compactNumber(record.marketCap) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'operation'">
            <a-button type="link" size="small" @click="openStock(record.code)">历史</a-button>
          </template>
        </template>
        <template #emptyText>
          <a-empty description="暂无行情数据，请等待后台同步完成" />
        </template>
      </a-table>
    </a-card>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { TableColumnsType } from 'ant-design-vue';
import { api } from '@/api/client';
import type { RankingRow, SnapshotResponse } from '@/api/types';
import { changeClass, compactNumber, pct, price } from '@/utils/format';

const router = useRouter();
const data = ref<SnapshotResponse | null>(null);
const loading = ref(false);
const error = ref('');
const searchInput = ref('');
const search = ref('');
const sortBy = ref('pctChange');
const order = ref<'asc' | 'desc'>('desc');
const page = ref(1);
const pageSize = ref(50);
let debounceTimer: number | undefined;

const columns: TableColumnsType<RankingRow> = [
  { title: '股票', dataIndex: 'name', fixed: 'left', width: 170 },
  { title: '收盘价', dataIndex: 'close', align: 'right', width: 90 },
  { title: '涨跌幅', dataIndex: 'pctChange', align: 'right', width: 95 },
  { title: '涨跌额', dataIndex: 'changeAmount', align: 'right', width: 90 },
  { title: '成交量', dataIndex: 'volume', align: 'right', width: 105 },
  { title: '成交额', dataIndex: 'amount', align: 'right', width: 110 },
  { title: '换手率', dataIndex: 'turnover', align: 'right', width: 90 },
  { title: '总市值', dataIndex: 'marketCap', align: 'right', width: 110 },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 72 },
];

const pagination = computed(() => ({
  current: page.value,
  pageSize: pageSize.value,
  total: data.value?.total || 0,
  showSizeChanger: true,
  pageSizeOptions: ['20', '50', '100', '200'],
  showTotal: (total: number) => `共 ${total} 条`,
}));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api.getSnapshot({
      page: page.value,
      pageSize: pageSize.value,
      search: search.value,
      sortBy: sortBy.value,
      order: order.value,
    });
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : '行情加载失败';
  } finally {
    loading.value = false;
  }
}

function scheduleSearch() {
  page.value = 1;
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    search.value = searchInput.value.trim();
    load();
  }, 300);
}

function handleSearchChange() {
  if (!searchInput.value) {
    search.value = '';
    page.value = 1;
    load();
  } else {
    scheduleSearch();
  }
}

function applySearch() {
  window.clearTimeout(debounceTimer);
  search.value = searchInput.value.trim();
  page.value = 1;
  load();
}

function resetAndLoad() {
  page.value = 1;
  load();
}

function handleTableChange(nextPagination: { current?: number; pageSize?: number }) {
  page.value = nextPagination.current || 1;
  pageSize.value = nextPagination.pageSize || 50;
  load();
}

function openStock(code: string) {
  router.push({ path: '/historyrecords', query: { code } });
}

onMounted(load);
onBeforeUnmount(() => window.clearTimeout(debounceTimer));
</script>

<style scoped>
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
