import { AbortableRandomAccessTokenizer } from './AbortableRandomAccessTokenizer.js';
import type { INormalizedReadChunkOptions, IRandomAccessFileInfo, ITokenizerOptions } from './types.js';
export declare class BlobTokenizer extends AbortableRandomAccessTokenizer {
    private blob;
    fileInfo: IRandomAccessFileInfo;
    /**
     * Construct BlobTokenizer
     * @param blob - Blob to tokenize
     * @param options Tokenizer options
     */
    constructor(blob: Blob, options?: ITokenizerOptions);
    protected readAt(target: Uint8Array, options: INormalizedReadChunkOptions): Promise<number>;
}
