// app/(tabs)/call.tsx
import React, { useEffect } from "react";
import { StyleSheet, View, FlatList, Button } from "react-native";
import {
  AudioSession,
  LiveKitRoom,
  useTracks,
  VideoTrack,
  isTrackReference,
} from "@livekit/react-native";
import { useLocalSearchParams, router } from "expo-router";
import { Track } from "livekit-client";

export default function CallScreen() {
  const { livekitUrl, userToken } = useLocalSearchParams<{
    livekitUrl: string;
    userToken: string;
  }>();

  useEffect(() => {
    let start = async () => {
      await AudioSession.startAudioSession();
    };
    start();
    return () => {
      AudioSession.stopAudioSession();
    };
  }, []);

  return (
    <View style={styles.container}>
      <LiveKitRoom
        serverUrl={livekitUrl as string}
        token={userToken as string}
        connect={true}
        options={{
          adaptiveStream: { pixelDensity: "screen" },
        }}
        cameraEnabled={true}
        video={true}
        audio={true}
      >
        {/* useTracks NOW INSIDE LiveKitRoom */}
        <CallRoomView />
      </LiveKitRoom>
    </View>
  );
}

const CallRoomView = () => {
  const tracks = useTracks([Track.Source.Camera]); // ✅ Now in Room context

  const renderTrack = ({ item }: { item: any }) => {
    if (isTrackReference(item)) {
      return (
        <VideoTrack
          trackRef={item}
          style={styles.video}
          mirrorMode={item.isLocal}
        />
      );
    }
    return <View style={styles.video} />;
  };

  return (
    <>
      <FlatList
        data={tracks}
        renderItem={renderTrack}
        keyExtractor={(item, index) => `${item.source}-${index}`}
        style={styles.videoList}
      />
      <View style={styles.endCallButton}>
        <Button
          title="End Call"
          onPress={() => router.back()}
          color="#ff4444"
        />
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  videoList: {
    flex: 1,
  },
  video: {
    width: "100%",
    height: 300,
    backgroundColor: "#000",
  },
  endCallButton: {
    padding: 20,
    backgroundColor: "white",
  },
});
