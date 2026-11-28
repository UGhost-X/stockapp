import { createApp } from 'vue';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Descriptions,
  Empty,
  Input,
  Layout,
  Progress,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
} from 'ant-design-vue';
import 'ant-design-vue/dist/reset.css';
import '@/assets/style/index.less';
import App from './App.vue';
import router from './router';

const app = createApp(App);

[
  Alert, Button, Card, Col, ConfigProvider, Descriptions, Empty, Input, Layout,
  Progress, Row, Select, Space, Spin, Statistic, Table, Tag,
].forEach((component) => app.use(component));

app.use(router);
app.mount('#app');
