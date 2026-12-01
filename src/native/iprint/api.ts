// The renderer API of the capture features, exposed by the preload as `window.iprintAPI`.
// Each feature adds its own namespace by module augmentation, from its own file:
//
//   declare module "./api" {
//   	interface IprintApi {
//   		gallery: GalleryApi;
//   	}
//   }
//
// so features never edit a shared list.
export interface IprintApi {}
