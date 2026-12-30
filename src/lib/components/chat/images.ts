export const MAX_IMAGES = 6;
/** Longest side: more detail than this does not reach the model, and the message would weigh for nothing. */
const MAX_SIDE = 1800;
/** Below this it travels as it is. */
const LIGHT = 1_500_000;

/** An image ready to go with a message. */
export interface Attached {
	id: string;
	name: string;
	/** data: PNG or JPEG, which every server reads. */
	url: string;
}

const asUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
	const reader = new FileReader();
	reader.onload = () => resolve(reader.result as string);
	reader.onerror = () => reject(reader.error);
	reader.readAsDataURL(blob);
});

/** Any image the browser can show. A big one is reduced, and any other format is turned into one the model reads. */
export async function readImage(name: string, blob: Blob): Promise<Attached> {
	const at = URL.createObjectURL(blob);
	try {
		const img = new Image();
		img.src = at;
		await img.decode();
		// A drawing may not say its size.
		const [w, h] = [img.naturalWidth || 1024, img.naturalHeight || 768];
		const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
		const ready = scale === 1 && blob.size < LIGHT && /^image\/(?:png|jpeg)$/.test(blob.type);
		let url: string;
		if (ready) url = await asUrl(blob);
		else {
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(w * scale));
			canvas.height = Math.max(1, Math.round(h * scale));
			const pen = canvas.getContext('2d')!;
			pen.drawImage(img, 0, 0, canvas.width, canvas.height);
			url = canvas.toDataURL('image/png');
			if (url.length > LIGHT * 1.4) {
				// JPEG has no transparency: without this it would turn black.
				pen.globalCompositeOperation = 'destination-over';
				pen.fillStyle = '#fff';
				pen.fillRect(0, 0, canvas.width, canvas.height);
				url = canvas.toDataURL('image/jpeg', 0.88);
			}
		}
		return { id: crypto.randomUUID(), name: name || 'image', url };
	} finally {
		URL.revokeObjectURL(at);
	}
}
