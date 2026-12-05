<script setup lang="ts">
// Iconsax "broken" style. Imported one by one so only these ship.
import Add from 'vue-iconsax/dist/components/icons/Add.vue.js'
import ArrowDown from 'vue-iconsax/dist/components/icons/ArrowDown.vue.js'
import ArrowDown2 from 'vue-iconsax/dist/components/icons/ArrowDown2.vue.js'
import ArrowLeft from 'vue-iconsax/dist/components/icons/ArrowLeft.vue.js'
import ArrowRight from 'vue-iconsax/dist/components/icons/ArrowRight.vue.js'
import ArrowUp from 'vue-iconsax/dist/components/icons/ArrowUp.vue.js'
import Box from 'vue-iconsax/dist/components/icons/Box.vue.js'
import CloseCircle from 'vue-iconsax/dist/components/icons/CloseCircle.vue.js'
import Copy from 'vue-iconsax/dist/components/icons/Copy.vue.js'
import DocumentDownload from 'vue-iconsax/dist/components/icons/DocumentDownload.vue.js'
import DocumentText from 'vue-iconsax/dist/components/icons/DocumentText.vue.js'
import DocumentUpload from 'vue-iconsax/dist/components/icons/DocumentUpload.vue.js'
import Element3 from 'vue-iconsax/dist/components/icons/Element3.vue.js'
import Folder from 'vue-iconsax/dist/components/icons/Folder.vue.js'
import Hierarchy from 'vue-iconsax/dist/components/icons/Hierarchy.vue.js'
import Home from 'vue-iconsax/dist/components/icons/Home.vue.js'
import Menu from 'vue-iconsax/dist/components/icons/Menu.vue.js'
import Moon from 'vue-iconsax/dist/components/icons/Moon.vue.js'
import More from 'vue-iconsax/dist/components/icons/More.vue.js'
import Notification from 'vue-iconsax/dist/components/icons/Notification.vue.js'
import Play from 'vue-iconsax/dist/components/icons/Play.vue.js'
import SearchNormal1 from 'vue-iconsax/dist/components/icons/SearchNormal1.vue.js'
import Setting2 from 'vue-iconsax/dist/components/icons/Setting2.vue.js'
import Sun1 from 'vue-iconsax/dist/components/icons/Sun1.vue.js'
import Task from 'vue-iconsax/dist/components/icons/Task.vue.js'
import TickCircle from 'vue-iconsax/dist/components/icons/TickCircle.vue.js'
import Trash from 'vue-iconsax/dist/components/icons/Trash.vue.js'
import Warning2 from 'vue-iconsax/dist/components/icons/Warning2.vue.js'

const icons = {
  add: Add, down: ArrowDown, chevron: ArrowDown2, left: ArrowLeft, right: ArrowRight, up: ArrowUp,
  box: Box, close: CloseCircle, copy: Copy, download: DocumentDownload, file: DocumentText,
  upload: DocumentUpload, templates: Element3, folder: Folder, flow: Hierarchy, home: Home, menu: Menu,
  moon: Moon, more: More, bell: Notification, play: Play, search: SearchNormal1, settings: Setting2,
  sun: Sun1, runs: Task, check: TickCircle, trash: Trash, warning: Warning2,
}

withDefaults(defineProps<{ name: keyof typeof icons; size?: number }>(), { size: 20 })
</script>

<template>
  <component :is="icons[name]" type="broken" :size="size" color="currentColor" class="shrink-0" aria-hidden="true" />
</template>
