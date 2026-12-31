// Opens directions to the terminal in a map app (docs/design/directions.md).
// Apple Maps opens through MapKit (named item, route preview in the way the
// rider gets there), Google Maps and Waze through their https links, which open
// the app by its universal link (or the browser without it). WhenBoat never
// passes a position: each map app routes from where it finds the rider.

import Foundation
import MapKit
import WhenBoatKit

#if os(iOS)
import UIKit
#else
import AppKit
#endif

@MainActor
enum DirectionsOpener {
    static func open(_ link: DirectionsLink) {
        if link.app == .appleMaps {
            openInAppleMaps(link)
        } else if let text = link.url, let url = URL(string: text) {
            #if os(iOS)
            UIApplication.shared.open(url)
            #else
            NSWorkspace.shared.open(url)
            #endif
        }
    }

    /// An `MKMapItem` at the point, named for the terminal, opened in Maps
    /// with the directions mode (not the maps.apple.com URL: its directions
    /// form needs iOS 18.4 / macOS 15.4 and takes no name).
    static func openInAppleMaps(_ link: DirectionsLink) {
        let place = CLLocation(latitude: link.point.latitude, longitude: link.point.longitude)
        let item: MKMapItem
        if #available(iOS 26, macOS 26, *) {
            item = MKMapItem(location: place, address: nil)
        } else {
            item = MKMapItem(placemark: MKPlacemark(coordinate: place.coordinate))
        }
        item.name = link.name
        let mode: String =
            switch link.mode {
            case .cycling: MKLaunchOptionsDirectionsModeCycling
            case .driving: MKLaunchOptionsDirectionsModeDriving
            case .transit: MKLaunchOptionsDirectionsModeTransit
            default: MKLaunchOptionsDirectionsModeWalking
            }
        item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: mode])
    }
}

/// Which map apps the device has, the one place that asks the system
/// (`canOpenURL`, deprecated in iOS 27 but working; the schemes are the
/// Info.plist's `LSApplicationQueriesSchemes`). The answer never leaves the
/// device. The Mac never asks: Apple Maps only.
@MainActor
enum MapAppAvailability {
    static func installed() -> InstalledMapApps {
        #if os(iOS)
        InstalledMapApps.probe { UIApplication.shared.canOpenURL($0) }
        #else
        .appleMapsOnly
        #endif
    }
}
