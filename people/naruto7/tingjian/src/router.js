// 路由用 hash 模式：部署到静态托管后，任何页面按 F5 都不会 404。
import { createRouter, createWebHashHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import PlaceView from './views/PlaceView.vue';
import CommunityView from './views/CommunityView.vue';
import TimeView from './views/TimeView.vue';
import MineView from './views/MineView.vue';
// 不在进站路上的四页按需加载（首屏的包小一点）
const AboutView = () => import('./views/AboutView.vue');
const GuideView = () => import('./views/GuideView.vue');
const LabView = () => import('./views/LabView.vue');
const ShelfView = () => import('./views/ShelfView.vue');
const SandView = () => import('./views/SandView.vue');

export const NAV = [
  { name: 'home', to: '/', label: '留声机', hint: '何处' },
  { name: 'community', to: '/community', label: '社区', hint: '众人' },
  { name: 'time', to: '/time', label: '年轮', hint: '何时' },
  { name: 'mine', to: '/mine', label: '我的', hint: '我' },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: '留声机', mode: 'home' } },
    { path: '/place/:id', name: 'place', component: PlaceView, meta: { title: '地点', mode: 'place' } },
    { path: '/community', name: 'community', component: CommunityView, meta: { title: '社区', mode: 'community' } },
    { path: '/time', name: 'time', component: TimeView, meta: { title: '年轮', mode: 'time' } },
    { path: '/mine', name: 'mine', component: MineView, meta: { title: '我的', mode: 'mine' } },
    // 唱片架盖满屏幕：舞台退进刻槽里、不画（mode: screen）
    { path: '/shelf', name: 'shelf', component: ShelfView, meta: { title: '唱片架', mode: 'screen' } },
    { path: '/lab', name: 'lab', component: LabView, meta: { title: '样张', mode: 'home' } },
    { path: '/about', name: 'about', component: AboutView, meta: { title: '关于', mode: 'home' } },
    { path: '/guide', name: 'guide', component: GuideView, meta: { title: '说明', mode: 'home' } },   // 顶栏右上「？」进：两个动作、四个板块、藏起来的东西
    { path: '/sand', name: 'sand', component: SandView, meta: { title: '沙画', mode: 'sand' } },   // 不进导航：入口在晨兴音乐厅、「关于」、声纹旁
    { path: '/:rest(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
});
router.afterEach((to) => {
  document.title = to.name === 'home' ? '听见校园 · 有些声音，比我们在这里待得久' : `${to.meta.title} · 听见校园`;
});
export default router;
