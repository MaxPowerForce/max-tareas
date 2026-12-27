import type { Task } from '../types/models';

/** La marca se conserva hasta que el usuario la quite, aunque cambie la fecha. */
export function isInMyDay(task: Pick<Task, 'myDay'>): boolean {
  return Boolean(task.myDay);
}
