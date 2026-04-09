/**
 * Store de autenticación con Pinia.
 *
 * Guarda el token y el usuario de la sesión.
 * Persiste el token en localStorage para no perderlo al recargar.
 */
import { defineStore } from 'pinia'
import { authService } from '@/services/authService'

const TOKEN_KEY = 'auth_token'
const USER_KEY = 'auth_user'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: null,
    user: null
  }),

  getters: {
    isAuthenticated: (state) => !!state.token
  },

  actions: {
    async login(credentials) {
      const { token, user } = await authService.login(credentials)
      this.token = token
      this.user = user
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(USER_KEY, JSON.stringify(user))
    },

    logout() {
      this.token = null
      this.user = null
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
    },

    // Se llama al arrancar la app para recuperar la sesión guardada
    loadTokenFromStorage() {
      const token = localStorage.getItem(TOKEN_KEY)
      const user = localStorage.getItem(USER_KEY)
      if (token) {
        this.token = token
        this.user = user ? JSON.parse(user) : null
      }
    }
  }
})
