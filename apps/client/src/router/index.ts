import { createRouter, createWebHistory } from 'vue-router';
import CatalogView from '../views/CatalogView.vue';
import ProductDetailView from '../views/ProductDetailView.vue';
import CheckoutView from '../views/CheckoutView.vue';
import LoginView from '../views/LoginView.vue';
import RegisterView from '../views/RegisterView.vue';
import AdminCatalogView from '../views/AdminCatalogView.vue';
import SagaMonitorView from '../views/SagaMonitorView.vue';
import SecurityView from '../views/SecurityView.vue';
import { useAuthStore } from '../stores/auth.store';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'catalog',
      component: CatalogView,
    },
    {
      path: '/products/:id',
      name: 'product-detail',
      component: ProductDetailView,
    },
    {
      path: '/orders/:id',
      name: 'order-status',
      component: CheckoutView,
      meta: { requiresAuth: true },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
    },
    {
      path: '/register',
      name: 'register',
      component: RegisterView,
    },
    {
      path: '/admin',
      name: 'admin',
      component: AdminCatalogView,
      meta: { requiresAuth: true, requiresAdmin: true },
    },
    {
      path: '/architecture-monitor',
      name: 'architecture-monitor',
      component: SagaMonitorView,
    },
    {
      path: '/security',
      name: 'security',
      component: SecurityView,
      meta: { requiresAuth: true },
    },
  ],
});

router.beforeEach(async (to) => {
  if (to.meta.requiresAuth || to.meta.requiresAdmin) {
    const authStore = useAuthStore();
    await authStore.restoreSessionIfAvailable();
    if (!authStore.isAuthenticated) {
      return { path: '/login', query: { redirect: to.fullPath } };
    }
    if (to.meta.requiresAdmin && !authStore.isAdmin) {
      return { path: '/' };
    }
  }
  return true;
});
