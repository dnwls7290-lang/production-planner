import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // 상대 경로로 빌드해서 어느 주소에 올려도 열리게
  base: './',
  // 엑셀 라이브러리는 처음 불러올 때 개발 서버가 새로고침되지 않도록 미리 준비
  optimizeDeps: { include: ['exceljs'] },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
