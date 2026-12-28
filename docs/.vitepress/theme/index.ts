import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import './custom.css'

export default {
  extends: DefaultTheme,
  // At the top of every page: the site shows the develop branch, not a release
  Layout: () => h(DefaultTheme.Layout, null, {
    'doc-before': () => h('p', { class: 'preview-note' },
      'Preview version: these docs describe the next version of ParaCharts, so some features here may not be released yet.')
  })
}
