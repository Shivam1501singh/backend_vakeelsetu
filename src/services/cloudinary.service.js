import { v2 as cloudinary } from 'cloudinary';

// Configure Cloudinary SDK with environment variables
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'placeholder',
  api_key: process.env.CLOUDINARY_API_KEY || 'placeholder',
  api_secret: process.env.CLOUDINARY_API_SECRET || 'placeholder',
});

let cloudinaryClient = cloudinary;

/**
 * Allows injecting a mock Cloudinary client in tests.
 */
export const setCloudinaryClient = (client) => {
  cloudinaryClient = client || cloudinary;
};

/**
 * Uploads a file buffer directly to Cloudinary.
 * @param {Buffer} fileBuffer - The memory buffer of the file.
 * @param {string} [publicId] - Optional predefined public ID (for overwrite).
 * @param {object} [customOptions] - Optional Cloudinary upload options (e.g. folder, format, public_id).
 * @returns {Promise<{ url: string, publicId: string }>}
 */
export const uploadBufferToCloudinary = (fileBuffer, publicId = null, customOptions = {}) => {
  return new Promise((resolve, reject) => {
    const options = {
      folder: process.env.CLOUDINARY_FOLDER || 'advocates',
      resource_type: 'image',
      ...customOptions,
    };

    if (publicId && !customOptions.public_id) {
      options.public_id = publicId.split('/').pop(); // strip folder prefix if present
      options.overwrite = true;
    }

    const uploadStream = cloudinaryClient.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) {
          return reject(new Error(`Cloudinary upload failed: ${error.message}`));
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(fileBuffer);
  });
};

/**
 * Deletes an asset from Cloudinary using public ID.
 * @param {string} publicId - Cloudinary public ID.
 * @returns {Promise<any>}
 */
export const deleteFromCloudinary = async (publicId) => {
  if (!publicId) return;
  try {
    return await cloudinaryClient.uploader.destroy(publicId);
  } catch (error) {
    console.error('Failed to delete image from Cloudinary:', error.message);
  }
};

/**
 * Deletes an empty folder on Cloudinary (best-effort, ignores errors).
 * @param {string} folderPath - Cloudinary folder path.
 */
export const deleteCloudinaryFolder = async (folderPath) => {
  if (!folderPath) return;
  try {
    return await cloudinaryClient.api.delete_folder(folderPath);
  } catch {
    // Ignore if folder doesn't exist or isn't empty
  }
};

/**
 * Uploads an advocate document image buffer as a private Cloudinary asset.
 * Never returns or persists a permanent public URL.
 * @param {Buffer} fileBuffer
 * @param {string} folder
 * @returns {Promise<{ publicId: string, format: string }>}
 */
export const uploadPrivateImageToCloudinary = (fileBuffer, folder) => {
  return new Promise((resolve, reject) => {
    const options = {
      folder,
      resource_type: 'image',
      type: 'private'
    };

    const uploadStream = cloudinaryClient.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) {
          return reject(new Error(`Cloudinary private upload failed: ${error.message}`));
        }
        resolve({
          publicId: result.public_id,
          format: result.format || 'jpg'
        });
      }
    );

    uploadStream.end(fileBuffer);
  });
};

/**
 * Generates a short-lived signed URL (default 10 minutes) for a private Cloudinary image.
 * @param {string|null} publicId
 * @param {string|null} format
 * @param {number} [ttlSeconds=600]
 * @returns {{ viewUrl: string|null, viewUrlExpiresAt: string|null }}
 */
export const getPrivateDocumentSignedUrl = (publicId, format, ttlSeconds = 600) => {
  if (!publicId || !format) {
    return { viewUrl: null, viewUrlExpiresAt: null };
  }
  const expiresAtEpoch = Math.floor(Date.now() / 1000) + ttlSeconds;
  const viewUrl = cloudinaryClient.utils.private_download_url(publicId, format, {
    resource_type: 'image',
    type: 'private',
    expires_at: expiresAtEpoch
  });
  return {
    viewUrl,
    viewUrlExpiresAt: new Date(expiresAtEpoch * 1000).toISOString()
  };
};

/**
 * Deletes a private image asset from Cloudinary without logging sensitive publicId.
 * @param {string|null} publicId
 * @returns {Promise<any>}
 */
export const deletePrivateImageFromCloudinary = async (publicId) => {
  if (!publicId) return;
  try {
    return await cloudinaryClient.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'private'
    });
  } catch (error) {
    console.error('Failed to delete private document from Cloudinary:', error.message);
  }
};
