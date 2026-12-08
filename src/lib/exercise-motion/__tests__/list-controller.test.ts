import { MotionListControllerCore } from '../list-controller';

describe('MotionListControllerCore (08 §3.4, 15 list-controller.test)', () => {
  it('ao ativar B, A recebe aviso de desativação', () => {
    const c = new MotionListControllerCore({ now: () => 0 });
    const seen: (string | null)[] = [];
    c.subscribe((id) => seen.push(id));
    c.report('A', 1);
    c.report('B', 1); // empate: A continua
    expect(c.active).toBe('A');
    c.activate('B');
    expect(c.active).toBe('B');
    expect(seen).toEqual(['A', 'B']);
  });
  it('histerese de 300 ms ignora oscilação', () => {
    let t = 0;
    const c = new MotionListControllerCore({ now: () => t });
    c.report('A', 1);
    t = 100; c.report('A', 0.4); c.report('B', 0.9);
    expect(c.active).toBe('A');
    t = 500; c.report('B', 0.95);
    expect(c.active).toBe('B');
  });
  it('toque explícito vence visibilidade até unpin', () => {
    let t = 0;
    const c = new MotionListControllerCore({ now: () => t });
    c.activate('A');
    t = 1000; c.report('B', 1); c.report('A', 0);
    expect(c.active).toBe('A');
    c.unpin(); t = 2000; c.report('B', 1);
    expect(c.active).toBe('B');
  });
  it('item ativo removido passa a vez ao mais visível', () => {
    let t = 0;
    const c = new MotionListControllerCore({ now: () => t });
    c.report('A', 1); c.report('B', 0.8);
    t = 1000; c.remove('A');
    expect(c.active).toBe('B');
    c.remove('B');
    expect(c.active).toBeNull();
  });
});
