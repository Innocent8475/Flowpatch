import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

export function useResizeObserver(target: Readonly<Ref<HTMLElement | null>>) {
  const width = ref(0)
  const observer = new ResizeObserver(([entry]) => { width.value = entry!.contentRect.width })
  watch(target, el => {
    observer.disconnect()
    if (el) observer.observe(el)
  })
  onBeforeUnmount(() => observer.disconnect())
  return width
}
