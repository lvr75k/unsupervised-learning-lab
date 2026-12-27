import { defineConfig } from 'vite';

// Relative base: the build works at any address, including
// https://<user>.github.io/<repository>/ on GitHub Pages.
export default defineConfig({ base: './' });
