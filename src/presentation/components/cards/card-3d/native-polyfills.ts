/**
 * Runtime gaps on React Native that three.js / React Three Fiber assume a browser fills.
 * Each stand-in is installed only when the real API is missing.
 */
const scope = globalThis as Record<string, unknown>;

/*
 * three.js's WebGLRenderer uses WeakRef and FinalizationRegistry to prune its internal caches when
 * geometries and textures are garbage-collected. Hermes (React Native 0.81) has no
 * FinalizationRegistry, so creating a renderer throws. With these stand-ins the renderer forgets
 * resources on dispose() rather than on GC; the card components dispose everything they create.
 */
if (typeof scope.WeakRef === 'undefined') {
  scope.WeakRef = class WeakRefStandIn<T extends object> {
    private readonly target: T;

    constructor(target: T) {
      this.target = target;
    }

    deref(): T | undefined {
      return this.target;
    }
  };
}

if (typeof scope.FinalizationRegistry === 'undefined') {
  scope.FinalizationRegistry = class FinalizationRegistryStandIn {
    register(): void {}

    unregister(): boolean {
      return false;
    }
  };
}

/*
 * Without the native Performance module (e.g. in Expo Go on Android), React Native installs a
 * `performance` object with only mark/measure/now. The development build of R3F's React reconciler
 * sees `measure` and then also calls `clearMeasures` for its profiler tracks, which throws.
 */
const performanceApi = scope.performance as { clearMeasures?: unknown } | undefined;
if (performanceApi && typeof performanceApi.clearMeasures !== 'function') {
  performanceApi.clearMeasures = () => {};
}

export {};
