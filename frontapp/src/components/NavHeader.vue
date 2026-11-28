<template>
  <header class="topbar">
    <router-link class="brand" to="/stockstatus">
      <span class="brand-mark">A</span>
      <span>
        <strong>沪深主板</strong>
        <small>本地行情数据终端</small>
      </span>
    </router-link>

    <nav class="nav-links">
      <router-link to="/stockstatus">市场概览</router-link>
      <router-link to="/stockanalysis">行情筛选</router-link>
      <router-link to="/historyrecords">个股历史</router-link>
      <router-link to="/logmanagement">数据同步</router-link>
    </nav>
  </header>
</template>

<script setup lang="ts"></script>

<style scoped>
.topbar {
  height: 64px;
  padding: 0 26px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  background: rgba(15, 23, 42, 0.96);
  color: #fff;
  position: sticky;
  top: 0;
  z-index: 20;
  box-shadow: 0 8px 30px rgba(15, 23, 42, 0.2);
  backdrop-filter: blur(12px);
}

.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  color: #fff;
  min-width: 190px;
}

.brand-mark {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 20px;
  background: linear-gradient(135deg, #38bdf8, #2563eb);
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
}

.brand strong,
.brand small {
  display: block;
}

.brand strong {
  font-size: 15px;
  letter-spacing: 0.04em;
}

.brand small {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 2px;
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
}

.nav-links a {
  color: #cbd5e1;
  padding: 9px 13px;
  border-radius: 8px;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}

.nav-links a:hover,
.nav-links a.router-link-active {
  color: #fff;
  background: rgba(56, 189, 248, 0.18);
}

@media (max-width: 720px) {
  .topbar {
    height: auto;
    padding: 12px 14px;
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }

  .nav-links {
    width: 100%;
  }

  .brand {
    min-width: 0;
  }
}
</style>
