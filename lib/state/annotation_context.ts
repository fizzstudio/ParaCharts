export type AnnotationCreator = 'User' | 'ParaCharts';

const annotationCreators = new WeakMap<object, AnnotationCreator>();

export function getAnnotationCreator(context: object): AnnotationCreator {
  return annotationCreators.get(context) ?? 'User';
}

export function withAnnotationCreator<T>(
  context: object,
  creator: AnnotationCreator,
  callback: () => T
): T {
  const previousCreator = annotationCreators.get(context);
  annotationCreators.set(context, creator);
  try {
    return callback();
  } finally {
    if (previousCreator === undefined) {
      annotationCreators.delete(context);
    } else {
      annotationCreators.set(context, previousCreator);
    }
  }
}
