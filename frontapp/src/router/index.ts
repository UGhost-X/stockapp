import { createRouter, createWebHistory } from 'vue-router';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/stockstatus' },
    {
      path: '/stockstatus',
      name: 'stockstatus',
      component: () => import('@/views/StockStatus.vue'),
      meta: { title: '市场概览' },
    },
    {
      path: '/stockanalysis',
      name: 'stockanalysis',
      component: () => import('@/views/StockAnalysis.vue'),
      meta: { title: '行情筛选' },
    },
    {
      path: '/historyrecords',
      name: 'historyrecords',
      component: () => import('@/views/HistoryRecords.vue'),
      meta: { title: '个股历史' },
    },
    {
      path: '/historyforce',
      redirect: '/stockanalysis',
    },
    {
      path: '/logmanagement',
      name: 'logmanagement',
      component: () => import('@/views/LogManagement.vue'),
      meta: { title: '数据同步' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/stockstatus' },
  ],
});

router.afterEach((to) => {
  document.title = `${String(to.meta.title || '沪深主板行情')} | 沪深主板行情`;
});

export default router;
