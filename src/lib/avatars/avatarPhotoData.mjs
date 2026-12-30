/**
 * A phone photo is often 4 to 12 MB and the avatar route accepts 3 MB, so the
 * photo is drawn at most 1536 px on its long edge before it is sent. JPEG, not
 * WebP: Safari cannot encode WebP.
 */
export async function avatarPhotoData(file) {
    const unreadable = new Error('Could not read the photo. Choose another file.');
    const url = URL.createObjectURL(file);
    try {
        const picture = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(unreadable);
            img.src = url;
        });
        const scale = Math.min(1, 1536 / Math.max(picture.naturalWidth, picture.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
        const pen = canvas.getContext('2d');
        if (!pen) throw unreadable;
        pen.fillStyle = '#ffffff';
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.88);
        if (!data.startsWith('data:image/jpeg;base64,')) throw unreadable;
        return data;
    } finally {
        URL.revokeObjectURL(url);
    }
}
