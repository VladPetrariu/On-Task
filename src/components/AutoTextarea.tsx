import { useLayoutEffect, useRef, type ComponentProps } from 'react'

/** A text box that grows with what you write instead of scrolling. */
export function AutoTextarea({ value, ...props }: ComponentProps<'textarea'>) {
  const box = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const element = box.current!
    const fit = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    // Also refit when the width changes, or when the box first becomes visible.
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])

  return <textarea ref={box} rows={1} value={value} {...props} />
}
