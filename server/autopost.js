import { createAutopostEngine } from './autopost/engine.js';
import { createAutopostHttp } from './autopost/http.js';

export function createAutopost(options = {}) {
  const engine = createAutopostEngine(options);
  const handle = createAutopostHttp(engine);
  return {
    engine,
    handle,
    start: () => engine.start(),
    stop: () => engine.stop(),
    tick: () => engine.tick(),
  };
}

export { createAutopostEngine } from './autopost/engine.js';
