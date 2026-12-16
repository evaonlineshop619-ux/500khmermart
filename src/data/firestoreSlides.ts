import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { clampNonEmpty, SLIDE_CONSTRAINTS, SlideItem } from './slides';

const SLIDES_COLLECTION = 'slides';
const DISPLAY_CONFIG_DOC_PATH = 'albumConfig/display';

interface FirestoreSlideDoc {
  title: string;
  cardTitle: string;
  location: string;
  cardLocation: string;
  category: 'campaigns' | 'architecture' | 'botanical';
  collectionLabel: string;
  src: string;
  visibility: 'public' | 'private';
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function subscribePublicSlides(
  onData: (slides: SlideItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, SLIDES_COLLECTION),
    where('visibility', '==', 'public'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SlideItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as FirestoreSlideDoc;
        const createdAtMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0;
        return {
          id: docSnap.id,
          category: data.category || 'campaigns',
          collectionLabel: data.collectionLabel || 'Studio Campaigns',
          cardTitle: data.cardTitle || data.title || 'Untitled Frame',
          title: data.title || data.cardTitle || 'Untitled Frame',
          cardLocation: data.cardLocation || data.location || 'Custom Upload',
          location: data.location || data.cardLocation || 'Custom Upload',
          src: data.src,
          isCustom: true,
          ownerId: data.ownerId,
          visibility: data.visibility,
          createdAtMs,
          source: 'cloud',
        };
      });

      items.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, SLIDES_COLLECTION);
    }
  );
}

export async function fetchPublicDisplayConfig(): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'albumConfig', 'display'));
    if (!snap.exists()) return [];
    const data = snap.data() as { hiddenBuiltInIds?: unknown };
    if (!Array.isArray(data.hiddenBuiltInIds)) return [];
    return data.hiddenBuiltInIds
      .filter((id): id is string => typeof id === 'string' && SLIDE_CONSTRAINTS.ID_PATTERN.test(id))
      .slice(0, SLIDE_CONSTRAINTS.HIDDEN_BUILTINS_MAX);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, DISPLAY_CONFIG_DOC_PATH);
  }
}

export async function savePublicDisplayConfig(
  hiddenBuiltInIds: string[],
  ownerId: string
): Promise<void> {
  const sanitizedIds = Array.from(
    new Set(
      hiddenBuiltInIds.filter(
        (id) =>
          typeof id === 'string' &&
          id.length >= 1 &&
          id.length <= SLIDE_CONSTRAINTS.ID_MAX &&
          SLIDE_CONSTRAINTS.ID_PATTERN.test(id)
      )
    )
  ).slice(0, SLIDE_CONSTRAINTS.HIDDEN_BUILTINS_MAX);

  const ref = doc(db, 'albumConfig', 'display');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        hiddenBuiltInIds: sanitizedIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        visibility: 'public',
        hiddenBuiltInIds: sanitizedIds,
        ownerId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, DISPLAY_CONFIG_DOC_PATH);
  }
}

export async function createPublicSlideInFirestore(
  slide: SlideItem,
  ownerId: string
): Promise<SlideItem> {
  const cleanSrc = slide.src.trim();
  if (
    cleanSrc.length === 0 ||
    cleanSrc.length > SLIDE_CONSTRAINTS.SRC_MAX ||
    !SLIDE_CONSTRAINTS.SRC_PATTERN.test(cleanSrc)
  ) {
    throw new Error('Image URL or compressed photo exceeds the allowed format or size limit.');
  }

  const rawId =
    SLIDE_CONSTRAINTS.ID_PATTERN.test(slide.id) &&
    slide.id.length <= SLIDE_CONSTRAINTS.ID_MAX
      ? slide.id
      : `slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const title = clampNonEmpty(slide.title, 'Custom Studio Frame', SLIDE_CONSTRAINTS.TITLE_MAX);
  const cardTitle = clampNonEmpty(
    slide.cardTitle,
    title,
    SLIDE_CONSTRAINTS.TITLE_MAX
  );
  const location = clampNonEmpty(
    slide.location,
    'Custom Upload',
    SLIDE_CONSTRAINTS.LOCATION_MAX
  );
  const cardLocation = clampNonEmpty(
    slide.cardLocation,
    location,
    SLIDE_CONSTRAINTS.LOCATION_MAX
  );
  const collectionLabel = clampNonEmpty(
    slide.collectionLabel,
    'Studio Campaigns',
    SLIDE_CONSTRAINTS.COLLECTION_LABEL_MAX
  );

  const payload = {
    title,
    cardTitle,
    location,
    cardLocation,
    category: slide.category || 'campaigns',
    collectionLabel,
    src: cleanSrc,
    visibility: 'public' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const docPath = `${SLIDES_COLLECTION}/${rawId}`;
  try {
    await setDoc(doc(db, SLIDES_COLLECTION, rawId), payload);
    return {
      ...slide,
      id: rawId,
      title,
      cardTitle,
      location,
      cardLocation,
      collectionLabel,
      src: cleanSrc,
      visibility: 'public',
      ownerId,
      isCustom: true,
      source: 'cloud',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteSlideFromFirestore(slideId: string): Promise<void> {
  const docPath = `${SLIDES_COLLECTION}/${slideId}`;
  try {
    await deleteDoc(doc(db, SLIDES_COLLECTION, slideId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
