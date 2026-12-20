// ANNOTATION LAYER NOTICES: the one PageNoticeSlots the annotation layers
// share, keyed by chart (its ParaView) and layer kind ('foreground' or
// 'background').
//
// Why a module of its own: AnnotationLayer listens through it (a rebuilt
// layer replaces the old layer's listener), and ParaView pauses and resumes
// it as the chart leaves and rejoins the page. annotation_layer.ts already
// imports ParaView, so ParaView importing annotation_layer.ts for this would
// make an import cycle; both import this instead.
//
// The leak this fixes, and why charts still hear each other's notices:
// lib/common/page_notices.ts.
import { PageNoticeSlots } from '../../../common/page_notices';

export const annotationNoticeSlots = new PageNoticeSlots<object>();
