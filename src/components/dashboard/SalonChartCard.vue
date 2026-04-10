<script setup>
/**
 * SalonChartCard — Gráfica en tiempo real de temperatura.
 * Se suscribe al topic MQTT y dibuja la línea con Chart.js (PrimeVue).
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { mqttService } from '@/services/mqttService'
import Card from 'primevue/card'
import Chart from 'primevue/chart'

const TOPIC = 'devices/salon/temperatura'
const MAX_POINTS = 30

const labels = ref([])
const temps = ref([])
const lastTemp = ref(null)

const chartData = computed(() => ({
  labels: labels.value,
  datasets: [
    { label: 'Temperatura (ºC)', data: temps.value, borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)', tension: 0.3, pointRadius: 2, fill: true }
  ]
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 300 },
  plugins: {
    legend: { display: false }
  },
  scales: {
    x: { ticks: { maxRotation: 0, maxTicksLimit: 8 } },
    y: { title: { display: true, text: 'ºC' }, beginAtZero: false }
  }
}

function handleMessage(topic, payload) {
  if (topic !== TOPIC) return
  try {
    const data = JSON.parse(payload)
    const now = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

    labels.value = [...labels.value, now].slice(-MAX_POINTS)
    temps.value  = [...temps.value, data.temperature].slice(-MAX_POINTS)
    lastTemp.value = data.temperature
  } catch (err) {
    console.warn('[SalonChart] Error:', err.message)
  }
}

let removeListener
onMounted(() => {
  mqttService.subscribe(TOPIC)
  removeListener = mqttService.onMessage(handleMessage)
})
onUnmounted(() => {
  mqttService.unsubscribe(TOPIC)
  removeListener?.()
})
</script>

<template>
  <Card class="salon-chart-card">
    <template #title>
      <div class="chart-title">
        <i class="pi pi-sun"></i>
        <span>Salón — Temperatura</span>
      </div>
    </template>

    <template #subtitle>
      Topic: <code>{{ TOPIC }}</code> ·
      <strong>{{ lastTemp != null ? lastTemp.toFixed(1) + ' ºC' : '—' }}</strong>
    </template>

    <template #content>
      <div class="chart-container">
        <Chart type="line" :data="chartData" :options="chartOptions" />
      </div>
    </template>
  </Card>
</template>

<style scoped>
.chart-title { display: flex; align-items: center; gap: 0.5rem; }
.chart-title i { color: #ef4444; }

.chart-container { position: relative; height: 250px; }

code {
  background: #f1f5f9;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 0.82em;
}
</style>
