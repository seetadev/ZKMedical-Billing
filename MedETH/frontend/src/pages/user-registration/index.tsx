// @ts-nocheck comment
import { useState, useRef } from "react";
import { ethers } from "ethers";
import doctorsideabi from "../../utils/abis/doctorsideabi.json";
import {
  Progress,
  Text,
  Stack,
  chakra,
  Icon,
  VisuallyHidden,
  Box,
  ButtonGroup,
  Button,
  Heading,
  Flex,
  FormControl,
  GridItem,
  FormLabel,
  Input,
  Select,
  SimpleGrid,
  InputLeftAddon,
  InputGroup,
  Textarea,
  FormHelperText,
  InputRightElement,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  Center,
} from "@chakra-ui/react";

import { useToast } from "@chakra-ui/react";
import Spinner from "@/components/Spinner/Spinner";

const UserRegistration = () => {
  const toast = useToast();

  const [name, setName] = useState("");
  const [age, setAge] = useState();
  const [email, setEmail] = useState("");
  const [loader, setLoader] = useState(false);

  if (loader) {
    return (
      <>
        <Spinner />
        <Center>Submitting registration...</Center>
      </>
    );
  }

  const handleSubmit = async () => {
    if (window.ethereum._state.accounts?.length !== 0) {
      try {
        setLoader(true);
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const signer = provider.getSigner();
        const contract = new ethers.Contract(
          process.env.NEXT_PUBLIC_DOCTORSIDE_ADDRESS,
          doctorsideabi,
          signer
        );

        const tx = await contract.createUser(
          name,
          "",
          "",
          age,
          email,
          "",
          "",
          "",
          3
        );
        setLoader(false);
        toast({
          title: "Registration request sent",
          description: "Please wait for the transaction to be confirmed",
          status: "info",
          duration: 1000,
          isClosable: true,
          position: "top-right",
        });
      } catch (e) {
        console.log(e);
        setLoader(false);
        toast({
          title: "Get MediToken to register",
          description: "Atleast 1 MediToken is required to register",
          status: "error",
          duration: 1000,
          isClosable: true,
          position: "top-right",
        });
      }
    }
  };

  return (
    <>
      <Box
        borderWidth="1px"
        rounded="lg"
        shadow="1px 1px 3px rgba(0,0,0,0.3)"
        maxWidth={800}
        p={6}
        m="10px auto"
        as="form"
      >
        <Heading w="100%" textAlign={"center"} fontWeight="normal" mb="2%">
          User Registration
        </Heading>

        <FormControl mr="5%">
          <FormLabel htmlFor="first-name" fontWeight={"normal"}>
            Name
          </FormLabel>
          <Input
            id="first-name"
            placeholder="Full name"
            onChange={(e) => setName(e.target.value)}
          />
        </FormControl>
        <FormControl mr="5%" mt="2%">
          <FormLabel htmlFor="age" fontWeight={"normal"}>
            Age
          </FormLabel>
          <NumberInput
            step={1}
            defaultValue={18}
            min={1}
            onChange={(value) => setAge(value)}
          >
            <NumberInputField />
            <NumberInputStepper>
              <NumberIncrementStepper />
              <NumberDecrementStepper />
            </NumberInputStepper>
          </NumberInput>
        </FormControl>
        <FormControl mt="2%" mr="5%">
          <FormLabel htmlFor="first-name" fontWeight={"normal"}>
            Email
          </FormLabel>
          <Input
            id="first-name"
            placeholder="Full name"
            onChange={(e) => setEmail(e.target.value)}
          />
        </FormControl>
        <Button onClick={handleSubmit} mt="2%">
          Submit
        </Button>
      </Box>
    </>
  );
};

export default UserRegistration;
