export interface SkinInfo {
  id: string
  name: string
  /** file:// or dev URL path loadable by GLTFLoader */
  url: string
  /** bundled | user */
  kind: 'bundled' | 'user'
}
