// @ts-nocheck comment
import {
  Heading,
  Avatar,
  Box,
  Center,
  Image,
  Flex,
  Text,
  Stack,
  Button,
  useColorModeValue,
} from "@chakra-ui/react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  useDisclosure,
} from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { ethers } from "ethers";

import { useSigner } from "wagmi";
import { useToast } from "@chakra-ui/react";
import doctorsideabi from "../../utils/abis/doctorsideabi.json";
import {
  fetchAndDecryptFromIpfs,
  isEncryptedIpfsReference,
} from "@/lib/crypto/encryptedIpfs";

const CardComponent = ({ sysUser, signal }) => {
  const age = sysUser.userAge.toNumber();
  const role = sysUser.userRole.toNumber();
  const userId = sysUser.userId.toNumber();

  const [size, setSize] = useState("md");
  const [decryptedDegreeUrl, setDecryptedDegreeUrl] = useState("");
  const [revokeDegreeUrl, setRevokeDegreeUrl] = useState<(() => void) | null>(null);
  const {
    isOpen: isEditOpen,
    onOpen: onEditOpen,
    onClose: onEditClose,
  } = useDisclosure();

  const handleCloseDegreeModal = () => {
    if (revokeDegreeUrl) {
      revokeDegreeUrl();
      setRevokeDegreeUrl(null);
    }
    setDecryptedDegreeUrl("");
    onEditClose();
  };

  useEffect(() => {
    return () => {
      if (revokeDegreeUrl) {
        revokeDegreeUrl();
      }
    };
  }, [revokeDegreeUrl]);

  const handleSizeClick = async (newSize) => {
    await handleDecryptDegree(sysUser[8]);
    setSize(newSize);
    onEditOpen();
  };

  const toast = useToast();

  const handleDecryptDegree = async (encryptedRefJson) => {
    try {
      if (!isEncryptedIpfsReference(encryptedRefJson)) {
        const gateway =
          process.env.NEXT_PUBLIC_IPFS_GATEWAY ||
          "https://gateway.lighthouse.storage/ipfs";
        setDecryptedDegreeUrl(`${gateway}/${encodeURIComponent(encryptedRefJson)}`);
        return;
      }
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      const handle = await fetchAndDecryptFromIpfs(encryptedRefJson, accounts[0]);
      if (revokeDegreeUrl) {
        revokeDegreeUrl();
      }
      const { url, revoke } = handle.createBlobUrl();
      setDecryptedDegreeUrl(url);
      setRevokeDegreeUrl(() => revoke);
    } catch (err: any) {
      toast({
        title: "Decryption Failed",
        description: err?.message || "Not authorized to decrypt this degree.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top-right",
      });
    }
  };

  const approveUser = async () => {
    if (window.ethereum._state.accounts?.length !== 0) {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();
      const contract = new ethers.Contract(
        process.env.NEXT_PUBLIC_DOCTORSIDE_ADDRESS,
        doctorsideabi,
        signer
      );

      const tx = await contract.approveUser(userId);

      const data = { email: sysUser[5] };
      fetch("http://localhost:5000/doctor-approval", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      })
        .then((response) => response.json())
        .then((data) => console.log(data))
        .catch((error) => console.error("Error:", error));

      await tx.wait();
      toast({
        title: "Registration approved! ",
        description: "Please refresh the page to see the results.",
        status: "success",
        duration: 9000,
        isClosable: true,
      });
    }
  };
  return (
    <div>
      <Center py={6}>
        <Box
          maxW={"325px"}
          w={"full"}
          bg={useColorModeValue("white", "gray.800")}
          boxShadow={"2xl"}
          rounded={"md"}
          overflow={"hidden"}
        >
          <Image
            h={"120px"}
            w={"full"}
            src={
              "https://images.unsplash.com/photo-1612865547334-09cb8cb455da?ixid=MXwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHw%3D&ixlib=rb-1.2.1&auto=format&fit=crop&w=634&q=80"
            }
            objectFit={"cover"}
          />
          <Flex justify={"center"} mt={-12}>
            <Avatar
              size={"xl"}
              src={`https://gateway.lighthouse.storage/ipfs/${sysUser[7]}`}
              alt={"Author"}
              css={{
                border: "2px solid white",
              }}
            />
          </Flex>

          <Box p={6}>
            <Stack spacing={0} align={"center"} mb={5}>
              <Heading fontSize={"2xl"} fontWeight={500} fontFamily={"body"}>
                {sysUser[1]}
              </Heading>
              {role == 1 && <Text color={"gray.500"}>Admin</Text>}
              {role == 2 && <Text color={"gray.500"}>Doctor</Text>}
              {role == 3 && <Text color={"gray.500"}>User</Text>}
              {role == 4 && <Text color={"gray.500"}>Others</Text>}
            </Stack>

            <Stack direction={"column"} justify={"left"}>
              <Stack spacing={0} align={"center"}>
                <Text fontWeight={600}>Email: {sysUser[5]}</Text>
              </Stack>

              <Stack spacing={0} align={"center"}>
                {role == 2 ? (
                  <Text fontWeight={600}>License No: {sysUser[3]}</Text>
                ) : null}
              </Stack>
              <Stack spacing={0} align={"center"}>
                <Text fontWeight={600}>Experience (in years): {age}</Text>
              </Stack>
            </Stack>

            <Button
              w={"full"}
              mt={8}
              bg={useColorModeValue("#151f21", "gray.900")}
              color={"white"}
              rounded={"md"}
              _hover={{
                transform: "translateY(-2px)",
                boxShadow: "lg",
              }}
              onClick={() => handleSizeClick("xl")}
            >
              View Degree
            </Button>
            {signal == 1 && (
              <Button
                w={"full"}
                mt={8}
                bg={useColorModeValue("#151f21", "gray.900")}
                color={"white"}
                rounded={"md"}
                _hover={{
                  transform: "translateY(-2px)",
                  boxShadow: "lg",
                }}
                onClick={approveUser}
              >
                Approve
              </Button>
            )}
            <Modal isOpen={isEditOpen} onClose={handleCloseDegreeModal}>
              <ModalOverlay />
              <ModalContent>
                <ModalHeader>Degree</ModalHeader>
                <ModalCloseButton />
                <ModalBody>
                  {role == 2 && decryptedDegreeUrl ? (
                    <Image src={decryptedDegreeUrl} alt="Decrypted degree" />
                  ) : (
                    <Text>User and other 3rd parties do not need a degree</Text>
                  )}
                </ModalBody>
                <ModalFooter>
                  <Button onClick={handleCloseDegreeModal}>Close</Button>
                </ModalFooter>
              </ModalContent>
            </Modal>
          </Box>
        </Box>
      </Center>
    </div>
  );
};

export default CardComponent;
