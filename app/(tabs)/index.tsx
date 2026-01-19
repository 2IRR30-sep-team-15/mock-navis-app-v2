import React, { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import {
  Platform,
  View,
  Text,
  TextInput,
  Button,
  StyleSheet,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  LiveKitRoom,
  useTracks,
  VideoTrack,
  isTrackReference,
} from "@livekit/react-native";
import { Track, Room, LocalTrackPublication } from "livekit-client";

import { io, Socket } from "socket.io-client";
import { router } from "expo-router";

const API_URL = process.env.EXPO_PUBLIC_API_URL!;
const SOCKET_URL = process.env.EXPO_PUBLIC_WS_URL!;
const LIVEKIT_URL = process.env.EXPO_PUBLIC_LIVEKIT_URL ?? "";

type CallSetupPayload = {
  operatorName: string;
  userId: string;
  userName: string;
  livekitUrl: string;
  userToken: string;
};

export default function HomeScreen() {
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);

  const [inCall, setInCall] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [localVideoPub, setLocalVideoPub] =
    useState<LocalTrackPublication | null>(null);

  useEffect(() => {
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
      // room?.disconnect;
    };
  }, [room]);

  const handleLogin = async () => {
    if (!userName) {
      Alert.alert("Missing data", "Please enter user name");
      return;
    }

    const res = await fetch(`${API_URL}/users/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName }),
    });

    if (!res.ok) {
      Alert.alert("Login error", `Status ${res.status}`);
      return;
    }

    const data = await res.json();
    const newUserId = data.userId as string;
    const newSessionId = data.sessionId as string;

    setUserId(newUserId);
    setSessionId(newSessionId);

    const socket = io(SOCKET_URL, {
      transports: ["websocket"],
      auth: { sessionId: newSessionId },
    });

    socketRef.current = socket;

    socket.on("connect", () => setWsConnected(true));
    socket.on("connect_error", (err) =>
      Alert.alert("Socket error", err.message),
    );
    socket.on("receiveOperatorResponse", (msg) => {
      console.log("receiveOperatorResponse", msg);
    });

    socket.on("call-setup", (payload) => {
      console.log("call-setup received", payload);
      router.push({
        pathname: "(tabs)/call",
        params: {
          livekitUrl: payload.livekitUrl || LIVEKIT_URL,
          userToken: payload.userToken,
        },
      });
      // handleCallSetup(payload);
    });

    // listen for call-setup, etc.
    setIsLoggedIn(true);
  };

  const handleCallOperator = () => {
    if (!socketRef.current || !socketRef.current.connected) {
      Alert.alert("Not connected", "Socket is not connected yet");
      return;
    }

    socketRef.current.emit("sendOperatorRequest", {
      payload: {
        // match OperatorRequestMessageDto
        userId,
        userName,
        // plus any other fields your DTO expects
      },
    });
  };

  const handleCallSetup = async (payload: CallSetupPayload) => {
    try {
      console.log("Received call setup", payload);
      const url = payload.livekitUrl || LIVEKIT_URL;
      const token = payload.userToken;

      const newRoom = new Room();
      setRoom(newRoom);

      newRoom.on(RoomEvent.Disconnected, () => {
        setInCall(false);
        setLocalVideoPub(null);
      });

      await newRoom.connect(url, token);

      const localVideo = await newRoom.localParticipant.setCameraEnabled(true, {
        facingMode: "environment", // rear camera
      });

      setLocalVideoPub(localVideo);
      setInCall(true);
    } catch (e) {
      console.error("Error joining LiveKit room", e);
      Alert.alert("Call error", "Could not start the call");
    }
  };

  const handleEndCall = async () => {
    if (room) {
      await room.disconnect();
      setRoom(null);
      setInCall(false);
      setLocalVideoPub(null);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Mock NAVIS App</Text>

      {!isLoggedIn && (
        <View style={styles.form}>
          <Text>User Name</Text>
          <TextInput
            style={styles.input}
            value={userName}
            onChangeText={setUserName}
            placeholder="Enter user name"
            placeholderTextColor="#999"
          />

          <Button title="Login" onPress={handleLogin} />
        </View>
      )}

      {isLoggedIn && !inCall && (
        <View style={styles.home}>
          <Text>
            Logged in as: {userName} ({userId})
          </Text>
          <Text>
            WS status: {wsConnected ? "Connected" : `Connecting / Closed`}
          </Text>
          <View style={{ marginTop: 16 }}>
            <Button title="Call Operator" onPress={handleCallOperator} />
          </View>
        </View>
      )}

      {inCall && room && (
        <View style={styles.callContainer}>
          <Text>In call</Text>
          {/* Show local rear camera preview */}
          {localVideoPub ? (
            <ParticipantView
              style={styles.video}
              trackPublication={localVideoPub}
            />
          ) : (
            <Text>Starting camera…</Text>
          )}
          <View style={{ marginTop: 16 }}>
            <Button title="End Call" onPress={handleEndCall} />
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 16,
    backgroundColor: "#fff",
  },
  title: {
    fontSize: 22,
    fontWeight: "600",
    marginBottom: 16,
  },
  form: {
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#999",
    padding: 8,
    borderRadius: 4,
    marginBottom: 12,
  },
  home: {
    gap: 8,
  },
  callContainer: {
    flex: 1,
    gap: 8,
  },
  video: {
    marginTop: 8,
    width: "100%",
    aspectRatio: 3 / 4,
    backgroundColor: "#000",
  },
});

const CallScreen = ({ url, token }: { url: string; token: string }) => {
  // Get all camera tracks (local + remote)
  const tracks = useTracks([Track.Source.Camera]);

  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect={true}
      options={{
        adaptiveStream: { pixelDensity: "screen" },
      }}
      cameraEnabled={true} // auto-enable camera
      video={true}
      audio={true}
    >
      <View style={styles.callContainer}>
        <FlatList
          data={tracks}
          renderItem={({ item }) => {
            if (isTrackReference(item)) {
              return <VideoTrack trackRef={item} style={styles.video} />;
            }
            return <View style={styles.video} />;
          }}
        />
      </View>
    </LiveKitRoom>
  );
};
