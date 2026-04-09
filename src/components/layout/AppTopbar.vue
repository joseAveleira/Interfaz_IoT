<script setup>
/**
 * Barra superior: botón de menú, título de la sección actual y logout.
 * El título se obtiene del meta de la ruta activa.
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import Button from 'primevue/button'

const emit = defineEmits(['toggle-sidebar'])

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const currentTitle = computed(() => route.meta.title || 'IoT Dashboard')

function handleLogout() {
  auth.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <header class="topbar">
    <div class="topbar-left">
      <Button
        icon="pi pi-bars"
        text
        rounded
        aria-label="Menú"
        @click="emit('toggle-sidebar')"
      />
      <h1 class="topbar-title">{{ currentTitle }}</h1>
    </div>

    <div class="topbar-right">
      <span v-if="auth.user" class="topbar-user">
        <i class="pi pi-user"></i>
        {{ auth.user.name || auth.user.email }}
      </span>
      <Button
        label="Cerrar sesión"
        icon="pi pi-sign-out"
        severity="secondary"
        outlined
        @click="handleLogout"
      />
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  padding: 0.75rem 1.5rem;
  height: 64px;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.topbar-title {
  font-size: 1.15rem;
  font-weight: 600;
  margin: 0;
  color: #1e293b;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.topbar-user {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #475569;
  font-size: 0.9rem;
}

@media (max-width: 640px) {
  .topbar-user {
    display: none;
  }
}
</style>
