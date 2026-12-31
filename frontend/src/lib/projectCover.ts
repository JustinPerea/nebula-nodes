import type { ProjectSummary } from './projects';

/** The pictures a card shows: one image, or up to four input references as
 * a mosaic when the project has made nothing yet. */
export function coverImages(project: Pick<ProjectSummary, 'cover' | 'thumbnail'>): { images: string[]; mosaic: boolean } {
  const cover = project.cover;
  if (cover && cover.images.length > 0) {
    const mosaic = cover.source === 'references' && cover.images.length > 1;
    return { images: mosaic ? cover.images.slice(0, 4) : cover.images.slice(0, 1), mosaic };
  }
  return { images: project.thumbnail ? [project.thumbnail] : [], mosaic: false };
}
