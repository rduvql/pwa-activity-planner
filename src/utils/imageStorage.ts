import type { Activity } from '../types';

/**
 * Handles storing and retrieving images in IndexedDB.
 */
export function useImageStorage() {
    const databaseName = 'activity-planner';
    const storeName = 'images';

    function _imageTransaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => () => T): Promise<T> {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(databaseName, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(storeName);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('The image database is blocked by another tab.'));
            request.onsuccess = () => {
                const database = request.result;
                let transaction: IDBTransaction | undefined;
                try {
                    transaction = database.transaction(storeName, mode);
                    const activeTransaction = transaction;
                    transaction.onabort = () => reject(activeTransaction.error ?? new Error('Image transaction aborted.'));
                    const result = run(transaction.objectStore(storeName));
                    transaction.oncomplete = () => resolve(result());
                } catch (error) {
                    transaction?.abort();
                    reject(error);
                } finally {
                    database.close();
                }
            };
        });
    }

    async function _storeImages(images: Map<string, Blob>) {
        if (!images.size) return;
        await _imageTransaction('readwrite', store => {
            images.forEach((blob, id) => store.add(blob, id));
            return () => undefined;
        });
    }

    function _createImageId() {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        return 'idb:' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    const _isStoredImage = (image: string) => image.startsWith('idb:');

    async function _storeImage(file: File): Promise<string> {
        const id = _createImageId();
        await _storeImages(new Map([[id, file.slice(0, file.size, file.type)]]));
        return id;
    }

    function _getImage(id: string): Promise<Blob | undefined> {
        return _imageTransaction('readonly', store => {
            const request = store.get(id);
            return () => request.result;
        });
    }

    function _getStorageSizeMB(): Promise<string> {
        return _imageTransaction('readonly', store => {
            let bytes = 0;
            const request = store.openCursor();
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) return;
                bytes += (cursor.value as Blob).size;
                cursor.continue();
            };
            return () => (bytes / (1024 * 1024)).toFixed(3);
        });
    }

    async function _storeEmbeddedImages(activities: Activity[]): Promise<Map<string, string>> {
        const references = new Map<string, string>();
        const images = new Map<string, Blob>();
        for (const activity of activities) {
            for (const image of activity.image ?? []) {
                if (!/^data:/i.test(image) || references.has(image)) continue;
                const blob = await (await fetch(image)).blob();
                const id = _createImageId();
                references.set(image, id);
                images.set(id, blob);
            }
        }
        await _storeImages(images);
        return references;
    }

    function _replaceEmbeddedImages(activity: Activity, references: Map<string, string>): Activity {
        return { ...activity, image: (activity.image ?? []).map(image => references.get(image) ?? image) };
    }

    async function _exportImage(id: string): Promise<string> {
        const blob = await _getImage(id);
        if (!blob) throw new Error('Image is missing from IndexedDB.');
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    async function _removeUnusedImages(images: Iterable<string>, readReferencedImages: () => Set<string>) {
        const candidates = new Set(Array.from(images).filter(_isStoredImage));
        if (!candidates.size) return;
        await _imageTransaction('readwrite', store => {
            // Read persisted references after opening the database, just before queuing deletes.
            const referenced = readReferencedImages();
            candidates.forEach(id => {
                if (!referenced.has(id)) store.delete(id);
            });
            return () => undefined;
        });
    }

    return {
        isStoredImage: _isStoredImage,
        storeImage: _storeImage,
        getImage: _getImage,
        getStorageSizeMB: _getStorageSizeMB,
        storeEmbeddedImages: _storeEmbeddedImages,
        replaceEmbeddedImages: _replaceEmbeddedImages,
        exportImage: _exportImage,
        removeUnusedImages: _removeUnusedImages,
    };
}
