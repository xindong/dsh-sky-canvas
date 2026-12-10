/** 悬浮控件上的滚轮转给画布，保持缩放/平移不被控件吞掉。 */
export const forwardWheel = (host: HTMLElement) => (event: WheelEvent) => {
  event.preventDefault();
  host.dispatchEvent(
    new WheelEvent("wheel", {
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      clientX: event.clientX,
      clientY: event.clientY,
      ctrlKey: event.ctrlKey,
      bubbles: true,
      cancelable: true,
    }),
  );
};
