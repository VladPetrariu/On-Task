import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from 'react'

const GROWS_BY_ITSELF = CSS.supports('field-sizing', 'content')

/** A text box that grows with what you write instead of scrolling. */
export function AutoTextarea({ ref, value, ...props }: ComponentProps<'textarea'>) {
  const box = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => box.current!)

  // When the text changes on another device, browsers move your cursor to the end of it.
  const cursor = box.current && ([box.current.selectionStart, box.current.selectionEnd] as const)
  useLayoutEffect(() => {
    const { selectionStart, selectionEnd } = box.current!
    const hasMoved = cursor && (cursor[0] !== selectionStart || cursor[1] !== selectionEnd)
    if (hasMoved && document.activeElement === box.current) box.current!.setSelectionRange(...cursor)
  }, [value])

  // For browsers that can't do this yet, such as Firefox.
  useLayoutEffect(() => {
    if (GROWS_BY_ITSELF) return
    const element = box.current!
    const fit = () => {
      // Measuring makes the box tiny for a moment. If the page got shorter along with it,
      // you'd lose your place in a long text.
      const page = element.parentElement!
      page.style.minHeight = `${page.offsetHeight}px`
      element.style.height = 'auto'
      // It has no height while it isn't visible yet. One line is a better start than none.
      if (element.scrollHeight) element.style.height = `${element.scrollHeight}px`
      page.style.minHeight = ''
    }
    fit()
    // Also refit when the width changes, or when the box first becomes visible.
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])

  return <textarea ref={box} rows={1} value={value} {...props} />
}
