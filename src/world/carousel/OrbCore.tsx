import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { portalFrameUVs, portalFramePositions, portalFrameIndices } from '../portalFrame.js';

function FloatingCard({ children }: { children: ReactNode }) {
    const groupRef = useRef<THREE.Group>(null);

    // Random holographic parameters for each card - truly independent floating
    const holoParams = useMemo(() => ({
        floatSpeed: 0.3 + Math.random() * 0.2,
        floatPhase: Math.random() * Math.PI * 2,
        rotXSpeed: 0.25 + Math.random() * 0.1,
        rotYSpeed: 0.2 + Math.random() * 0.1,
    }), []);

    useFrame((state) => {
        const t = state.clock.getElapsedTime();

        if (groupRef.current) {
            // Independent floating motion using unique phase and speed
            groupRef.current.position.y = Math.sin(t * holoParams.floatSpeed + holoParams.floatPhase) * 0.04;
            // Subtle 3D rotation for depth - also independent
            groupRef.current.rotation.x = Math.sin(t * holoParams.rotXSpeed + holoParams.floatPhase) * 0.015;
            groupRef.current.rotation.y = Math.sin(t * holoParams.rotYSpeed + holoParams.floatPhase * 0.7) * 0.02;
        }
    });

    return <group ref={groupRef}>{children}</group>;
}

export function ArenaPortalFrame({ imageUrl }: { imageUrl: string }) {
    const texture = useLoader(THREE.TextureLoader, imageUrl);
    return (
        <mesh userData={{ hubPortalFrame: true }} renderOrder={1}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[portalFramePositions, 3]} />
                <bufferAttribute attach="attributes-uv" args={[portalFrameUVs, 2]} />
                <bufferAttribute attach="index" args={[portalFrameIndices, 1]} />
            </bufferGeometry>
            <meshBasicMaterial map={texture} map-colorSpace={THREE.SRGBColorSpace}
                transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
        </mesh>
    );
}

interface OrbCoreProps {
    imageUrl?: string;
    scale?: [number, number];
    stationary: boolean;
}

export function OrbCore({ imageUrl, scale = [1, 1], stationary }: OrbCoreProps) {
    const [scaleX, scaleY] = scale;
    // Load texture if imageUrl is provided
    const texture = useMemo(() => {
        if (imageUrl) {
            const loader = new THREE.TextureLoader();
            const tex = loader.load(imageUrl, (loadedTex) => {
                loadedTex.wrapS = THREE.ClampToEdgeWrapping;
                loadedTex.wrapT = THREE.ClampToEdgeWrapping;
                // If the image has built-in transparent padding, we scale it UP to crop it out
                const repeatX = 1 / scaleX;
                const repeatY = 1 / scaleY;
                const offsetX = (1 - repeatX) / 2;
                const offsetY = (1 - repeatY) / 2;
                loadedTex.repeat.set(repeatX, repeatY);
                loadedTex.offset.set(offsetX, offsetY);
                loadedTex.needsUpdate = true;
            });
            tex.colorSpace = THREE.SRGBColorSpace;
            return tex;
        }
        return null;
    }, [imageUrl, scaleX, scaleY]);

    const poster = (
        <mesh>
            <planeGeometry args={[1, 1.5]} />
            {texture ? (
                <meshBasicMaterial map={texture} transparent />
            ) : (
                <meshStandardMaterial color="#0a1628" metalness={0.3} roughness={0.7} />
            )}
        </mesh>
    );
    return stationary ? poster : <FloatingCard>{poster}</FloatingCard>;
}
