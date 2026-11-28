<template>
  <a-config-provider :locale="zhCN">
    <div class="app-shell">
      <NavHeader />
      <main class="app-main">
        <router-view />
      </main>
    </div>
  </a-config-provider>
</template>

<script setup lang="ts">
import zhCN from 'ant-design-vue/es/locale/zh_CN';
import NavHeader from '@/components/NavHeader.vue';
</script>
