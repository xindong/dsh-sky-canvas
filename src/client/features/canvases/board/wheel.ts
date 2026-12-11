/** 悬浮控件上的滚轮转给画布，保持缩放/平移不被控件吞掉。 */
export const forwardWheel = (host: HTMLElement) => (event: WheelEvent) => {
  event.preventDefault();
  event.stopPropagation();
  host.dispatchEvent(
    new WheelEvent("wheel", {
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaZ: event.deltaZ,
      deltaMode: event.deltaMode,
      clientX: event.clientX,
      clientY: event.clientY,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      bubbles: true,
      cancelable: true,
    }),
  );
};
