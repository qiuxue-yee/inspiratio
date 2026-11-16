import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// BASE is the URL sub-path when hosted as a GitHub project page (e.g. /inspiratio/); '/' locally.
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [svelte()],
})
