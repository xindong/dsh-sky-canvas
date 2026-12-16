// Source: Cindy sky-canvas board/aurora.ts (MIT).
import {
  type Application,
  GlProgram,
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  type Sprite,
  UniformGroup,
} from "pixi.js";
import { reducedMotion, useSettings } from "../settings/store.ts";

// 每张画布只计算一次极光，明暗和星芒由各卡片独立控制。
const vertex = `precision highp float;
in vec2 aPosition;
out vec2 vUV;
void main(){ vUV=aPosition; gl_Position=vec4(aPosition*2.-1.,0.,1.); }`;
const fragment = `precision highp float;
in vec2 vUV;
uniform float t;
float hash(vec2 v) {
  vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float sq(float x){return x*x;}
// Each fold combines a soft field, a narrow ridge, and fine diffraction lines.
vec3 silk(vec2 p,float a,vec3 hue, float dir) {
  float x=p.x*dir;
  float phase=x*4.5+a;
  float d=p.y-(.36+.12*sin(phase)+.072*sin(phase*1.65-a*1.65)+.065*cos(2.8*x-a*1.1));
  float k=.7+.3*cos(phase*1.37-a*2.1);
  float h=(d+.07)*(.84+.25*sin(x*4.+a));
  float veil=.58/(1.+sq(h*8.5))+.21/(1.+sq(h*4.));
  float crest=.47/(1.+sq(d*39.));
  float lines=.5+.5*cos(196.*d+8.*sin(x*4.-a)+5.*sin(d*24.+a));
  float fine=lines*lines/(1.+sq(d*11.));
  float fiber=.66/(1.+sq((d+.023*sin(3.*x+a*1.8))*181.));
  float shine=.45+.55*sq(.5+.5*cos(phase*1.2+a));
  return (hue*(veil+crest+.06*fine)+mix(hue,vec3(.95),.54)*fiber*shine)*k;
}
void main(){
  vec2 p=vUV-.5;
  float a=t*.83;
  vec2 q=p+vec2(.035*sin(p.y*5.+a),.045*cos(p.x*4.-a));
  float w=.5+.5*sin(5.*p.x+a*.92);
  vec3 c=vec3(.066,.073,.111);
  c+=silk(q,a,mix(vec3(.07,.63,.76),vec3(.36,.23,.90),w),1.)*.91;
  c+=silk(-q,a+2.16,mix(vec3(.72,.23,.64),vec3(.14,.31,.98),w),1.)*.94;
  c+=silk(vec2(-q.x,q.y+.07),-a*.72+1.25,vec3(.15,.42,.83),1.)*.48;
  c+=silk(vec2(q.x,-q.y+.06),-a*.64+3.9,vec3(.52,.25,.77),1.)*.46;
  float r=length(p*vec2(1.17,1.));
  c*=.38+.62*smoothstep(.04,.42,r);
  c+=vec3(.06,.067,.10);
  c+=vec3(.08,.125,.26)/(1.+dot(p+vec2(0.,.119),p+vec2(0.,.119))*122.);
  vec2 stars=vUV*vec2(27.,20.)+vec2(t*.13,t*.23);
  vec2 cell=floor(stars);
  float z=hash(cell);
  vec2 dx=fract(stars)-.16-.68*vec2(hash(cell+5.),hash(cell+9.));
  float beam=1./(1.+dot(dx,dx)*960.);
  c+=vec3(.76,.86,1.)*beam*step(.74,z)*(.5+.45*sin(t*2.+z*67.))*smoothstep(.13,.33,r);
  c*=.88;
  c+=(hash(gl_FragCoord.xy)-.5)*.030;
  gl_FragColor=vec4(c,1.);
}`;

function createSurface() {
  const time = new UniformGroup({ t: { value: 0, type: "f32" } });
  const shader = new Shader({
    glProgram: GlProgram.from({ vertex, fragment }),
    resources: { time },
  });
  const geometry = new MeshGeometry({});
  const mesh = new Mesh({ geometry, shader });
  const texture = RenderTexture.create({ width: 256, height: 192 });
  return {
    texture,
    draw(app: Application, seconds: number) {
      time.uniforms.t = seconds;
      app.renderer.render({ container: mesh, target: texture, clear: true });
    },
    destroy() {
      mesh.destroy();
      geometry.destroy();
      shader.destroy();
      texture.destroy(true);
    },
  };
}

export class Aurora {
  private app?: Application;
  private surface?: ReturnType<typeof createSurface>;
  private cards = new Map<Sprite, (seconds: number, still: boolean) => void>();
  private frame?: number;
  private nextFrame = 0;
  private moved = false;
  private lastDraw = 0;
  private elapsed = 0;
  private busy = (): boolean => false;

  // 节点数据更新与下一次动画帧使用同一时钟，不在重绘时跳到静态构图。
  get time() {
    return this.elapsed;
  }
  get still() {
    return this.app?.renderer.name !== "webgl" || reducedMotion();
  }

  attach(app: Application, busy: () => boolean) {
    this.busy = busy;
    this.app = app;
    const system = window.matchMedia("(prefers-reduced-motion: reduce)");
    const off = useSettings.subscribe((s, prev) => {
      if (s.general.motion !== prev.general.motion) this.wake();
    });
    document.addEventListener("visibilitychange", this.wake);
    system.addEventListener("change", this.wake);
    window.addEventListener("resize", this.wake);
    this.wake();
    return () => {
      off();
      document.removeEventListener("visibilitychange", this.wake);
      system.removeEventListener("change", this.wake);
      window.removeEventListener("resize", this.wake);
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      this.frame = undefined;
      this.cards.clear();
      this.surface?.destroy();
      this.surface = undefined;
      this.app = undefined;
    };
  }

  update(sprite: Sprite, animate?: (seconds: number, still: boolean) => void) {
    if (animate) {
      if (this.surface) sprite.texture = this.surface.texture;
      this.cards.set(sprite, animate);
    } else this.cards.delete(sprite);
    this.wake();
  }

  // 视口变化、节点更新共用一次唤醒。屏幕外、后台和减少动画时不持续出帧。
  wake = () => {
    if (this.frame === undefined && this.app && this.cards.size)
      this.frame = requestAnimationFrame(this.tick);
  };

  // SDK 已在平移/缩放时绘制舞台。手势期间保留上一帧，停止后再继续光流。
  viewportChanged = () => {
    this.moved = true;
    this.nextFrame = performance.now() + 80;
    this.wake();
  };

  private tick = (now: number) => {
    this.frame = undefined;
    const app = this.app;
    if (!app || document.hidden || !this.cards.size || app.renderer.name !== "webgl") return;
    // 即使设备掉帧、两次视口事件隔得很远，发生位移的这一帧也交给 SDK。
    if (this.moved || now + 1 < this.nextFrame || (this.surface && this.busy())) {
      this.moved = false;
      this.wake();
      return;
    }
    const still = reducedMotion();
    this.elapsed += Math.min(100, Math.max(0, now - this.lastDraw)) / 1000;
    this.lastDraw = now;
    const seconds = still ? 3 : this.elapsed;
    let largest = 0;
    for (const [sprite, animate] of this.cards) {
      if (!sprite.parent || !sprite.parent.visible || sprite.destroyed) continue;
      const b = sprite.getBounds();
      if (b.maxX <= 0 || b.maxY <= 0 || b.minX >= app.screen.width || b.minY >= app.screen.height)
        continue;
      largest = Math.max(largest, b.width, b.height);
      this.surface ??= createSurface();
      if (sprite.texture !== this.surface.texture) sprite.texture = this.surface.texture;
      animate(seconds, still);
    }
    if (!largest || !this.surface) return;
    this.surface.draw(app, seconds);
    app.render();
    if (!still) {
      this.nextFrame = now + 1000 / (largest < 120 ? 10 : 30);
      this.wake();
    }
  };
}
